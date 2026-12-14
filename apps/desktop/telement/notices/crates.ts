/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Records in crates.json the Rust crates that the given packages are built from, replacing what it had for them. Needs
 * cargo, and downloads the sources of the packages and crates.
 * Usage: node crates.ts <name>@<version>...
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { cratesWithoutLicenseFile, type RustPackage, rustPackages } from "./rustPackages.ts";
import { parsePackageKey } from "./store.ts";
import { type Crates } from "./types.ts";

interface Crate {
    id: string;
    name: string;
    version: string;
    license: string | null;
    /** Null for crates that are in the repository of the package itself. */
    source: string | null;
    manifest_path: string;
    targets: { kind: string[] }[];
}

/** The parts of `cargo metadata`'s output that this uses. */
export interface CargoMetadata {
    packages: Crate[];
    resolve: {
        root: string;
        nodes: { id: string; deps: { pkg: string; dep_kinds: { kind: string | null }[] }[] }[];
    };
}

const LICENSE_FILE = /^(licen[sc]e|copying|copyright|notice|unlicense)/i;
const APACHE = "texts/Apache-2.0.txt";

/** Lists the third-party crates compiled into a package, leaving out build and dev dependencies and proc macros. */
export function listBuiltInCrates({ packages, resolve }: CargoMetadata): Crate[] {
    const crates = new Map(packages.map((crate) => [crate.id, crate]));
    const dependencies = new Map(resolve.nodes.map(({ id, deps }) => [id, deps]));
    const isMacro = (id: string): boolean => crates.get(id)!.targets.some(({ kind }) => kind.includes("proc-macro"));

    const ids = new Set([resolve.root]);
    for (const id of ids) {
        const builtIn = dependencies.get(id)!.filter(({ dep_kinds: kinds }) => kinds.some(({ kind }) => kind === null));
        for (const { pkg } of builtIn.filter(({ pkg }) => !isMacro(pkg))) ids.add(pkg);
    }
    return [...ids].map((id) => crates.get(id)!).filter(({ source }) => source !== null);
}

/** Whether Telement uses a crate under the Apache License, as it does wherever it can, since one text then serves all. */
export function isApacheLicensed(license: string): boolean {
    return !/ AND |[()]/.test(license) && license.split(/ OR |\//).some((name) => name.trim() === "Apache-2.0");
}

/** Chooses the license files of a crate to show: those for the MIT License if it's one to choose, or else all. */
export function chooseLicenseFiles(license: string, files: string[]): string[] {
    const mitFiles = files.filter((file) => /mit/i.test(file));
    return /\bMIT\b/.test(license) && !license.includes(" AND ") && mitFiles.length ? mitFiles : files;
}

async function downloadSources(rustPackage: RustPackage, version: string, directory: string): Promise<void> {
    const { repository, tagPrefix = "" } = rustPackage;
    if (!repository) throw new Error(`No repository to download version ${version} from`);
    const url = `https://codeload.github.com/${repository}/tar.gz/refs/tags/${tagPrefix}${version}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.statusText}`);

    const archive = `${directory}.tar.gz`;
    fs.writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
    fs.mkdirSync(directory);
    execFileSync("tar", ["-xzf", archive, "--strip-components=1", "-C", directory]);
}

function readMetadata({ manifest, features = [], targets }: RustPackage, directory: string): CargoMetadata[] {
    const options = ["--format-version", "1", "--manifest-path", path.join(directory, manifest)];
    return targets.map((target) => {
        const args = [...options, "--features", features.join(","), "--filter-platform", target];
        // Outside the sources, so their cargo or rustup config doesn't apply
        const cwd = path.dirname(directory);
        const output = execFileSync("cargo", ["metadata", ...args], { cwd, maxBuffer: 2 ** 30, encoding: "utf8" });
        return JSON.parse(output);
    });
}

/** Leaves out the crates and texts that no package has any longer. */
export function pruneCrates({ packages, crates, texts }: Crates): Crates {
    const keptCrates = new Set(Object.values(packages).flat());
    const prunedCrates = Object.fromEntries(Object.entries(crates).filter(([key]) => keptCrates.has(key)));
    const keptTexts = new Set(Object.values(prunedCrates).flatMap((crate) => crate.texts));
    const prunedTexts = Object.fromEntries(Object.entries(texts).filter(([id]) => keptTexts.has(id)));
    return { packages, crates: prunedCrates, texts: prunedTexts };
}

const repositoryDir = path.join(import.meta.dirname, "..", "..", "..", "..");
const output = path.join(import.meta.dirname, "crates.json");

async function main(keys: string[]): Promise<void> {
    const result: Crates = JSON.parse(fs.readFileSync(output, "utf8"));
    const temporaryDir = fs.mkdtempSync(path.join(os.tmpdir(), "crates-"));

    function addText(text: string): string {
        const id = createHash("sha256").update(text.replaceAll(/\s+/g, " ").trim()).digest("hex").slice(0, 8);
        result.texts[id] ??= text;
        return id;
    }

    function listTexts({ name, manifest_path: manifest }: Crate, license: string): string[] {
        const directory = path.dirname(manifest);
        const files = fs.readdirSync(directory).filter((file) => LICENSE_FILE.test(file));
        const addFiles = (names: string[]): string[] =>
            names.map((file) => addText(fs.readFileSync(path.join(directory, file), "utf8")));

        if (isApacheLicensed(license)) return [APACHE, ...addFiles(files.filter((file) => /^notice/i.test(file)))];
        if (files.length) return addFiles(chooseLicenseFiles(license, files));
        const text = cratesWithoutLicenseFile[name];
        if (!text) throw new Error(`${name} has no license file; name its text in rustPackages.ts`);
        return [text];
    }

    try {
        for (const key of keys.toSorted()) {
            const { name, version } = parsePackageKey(key);
            const rustPackage = rustPackages[name];
            if (!version || !rustPackage) {
                throw new Error(`${key}: give a package of rustPackages.ts as <name>@<version>`);
            }
            const { local } = rustPackage;
            for (const recorded of Object.keys(result.packages).filter((other) => other.startsWith(`${name}@`))) {
                delete result.packages[recorded];
            }
            console.log(`Reading the crates of ${key}`);
            let directory: string;
            if (local) {
                directory = path.join(repositoryDir, local);
            } else {
                directory = path.join(temporaryDir, key.replaceAll("/", "+"));
                await downloadSources(rustPackage, version, directory);
            }

            const crates = readMetadata(rustPackage, directory).flatMap(listBuiltInCrates);
            const crateKeys = new Set(crates.map((crate) => `${crate.name}@${crate.version}`));
            result.packages[key] = [...crateKeys].sort();
            for (const crate of crates) {
                const crateKey = `${crate.name}@${crate.version}`;
                if (!crate.license) throw new Error(`${crateKey} has no SPDX license in its Cargo.toml`);
                result.crates[crateKey] = { license: crate.license, texts: listTexts(crate, crate.license) };
            }
        }

        const sort = <T>(entries: Record<string, T>): Record<string, T> =>
            Object.fromEntries(Object.entries(entries).toSorted(([a], [b]) => (a < b ? -1 : 1)));
        const pruned = pruneCrates(result);
        fs.writeFileSync(
            output,
            JSON.stringify({ packages: sort(pruned.packages), crates: sort(pruned.crates), texts: sort(pruned.texts) }),
        );
        execFileSync("pnpm", ["exec", "oxfmt", output], { cwd: import.meta.dirname });
    } finally {
        fs.rmSync(temporaryDir, { recursive: true, force: true });
    }
}

// Whether this is run, rather than imported
if (fs.realpathSync(process.argv[1]) === import.meta.filename) {
    main(process.argv.slice(2)).catch((e) => {
        console.error(e);
        process.exitCode = 1;
    });
}
