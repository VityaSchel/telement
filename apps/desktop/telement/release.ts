/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/**
 * Signs a release's files with minisign, writes the update feeds of releases up to 1.12.37-1 next to them, and lists
 * what to upload.
 *
 * Usage: node apps/desktop/telement/release.ts <release directory> [--notes <text file>] [--minisign-key <file>]
 *        [--file-base <URL>]
 *
 * The directory holds the release's files under their release names (`telement-v<version>-macos-arm64.zip` and so
 * on). The version is the one in package.json, which the release was built with. Each file gets a `.minisig` made
 * with the key (by default `~/.minisign/telement.key`, asked for its password once), checked against
 * `release/minisign.pub`, which the app's updater installs nothing without. `--file-base` is for testing an update
 * before publishing it: the feeds then point at the files under that URL, and only at those that are there, and
 * nothing is signed.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

import { macFeedAsset, updateFileName, WINDOWS_FEED_ASSET } from "../src/telement/updateFeed.ts";

/** Where the files of each release are, under its tag. */
const RELEASE_DOWNLOADS = "https://git.hloth.dev/telement/telement-desktop/releases/download/";

/** The public key whose signatures the app's updater accepts, as a minisign public key file. */
const MINISIGN_PUBLIC_KEY_FILE = path.join(import.meta.dirname, "release", "minisign.pub");

/**
 * Forgejo's apt repository of the telement organization, and where the deb of each release goes in it. Releases after
 * 1.12.37-1 go here, to the owner of the repository; the valegram organization's apt repository keeps 1.12.37-1 for the
 * installs whose source line names it.
 */
const APT_REPOSITORY = "https://git.hloth.dev/api/packages/telement/debian";
const APT_DISTRIBUTION = "stable";
const APT_COMPONENT = "main";

/**
 * Throws unless the version is that of a release: Element's version and the number of the release on it, from 1.
 * A bare upstream version would rank above the later releases on it for the updaters (semver ranks 1.12.37 above
 * 1.12.37-2), and they would never update to them.
 */
export function checkReleaseVersion(version: string): void {
    if (!/^\d+\.\d+\.\d+-[1-9]\d*$/.test(version)) {
        throw new Error(
            `${version} isn't a release version: releases are numbered on Element's version from 1, as in 1.12.37-1`,
        );
    }
}

/** The names of a release's files. */
export function releaseFiles(version: string): {
    macZip: Record<"arm64" | "x86_64", string>;
    macDmg: string;
    windowsSetup: string;
    windowsZip: string;
    deb: string;
    tarGz: string;
} {
    const prefix = `telement-v${version}`;
    return {
        macZip: {
            arm64: updateFileName(version, "darwin", "arm64")!,
            x86_64: updateFileName(version, "darwin", "x64")!,
        },
        macDmg: `${prefix}-macos-arm64.dmg`,
        windowsSetup: updateFileName(version, "win32", "x64")!,
        windowsZip: `${prefix}-windows-x86_64.zip`,
        deb: `${prefix}-linux-x86_64.deb`,
        tarGz: `${prefix}-linux-x86_64.tar.gz`,
    };
}

/** The URL of a file of the release with this version, which stays the same once newer releases come out. */
export function releaseFileUrl(version: string, file: string): string {
    return `${RELEASE_DOWNLOADS}telement-v${version}/${file}`;
}

interface FeedDetails {
    version: string;
    /** The time of the release, ISO 8601 */
    date: string;
    notes?: string;
}

/** The JSON feed that Squirrel.Mac, Electron's updater on macOS, reads: the latest version and its zip. */
export function macFeed({ version, date, notes }: FeedDetails, zipUrl: string): string {
    const updateTo = { version, name: version, url: zipUrl, pub_date: date, ...(notes ? { notes } : {}) };
    return JSON.stringify({ currentRelease: version, releases: [{ version, updateTo }] }, null, 4) + "\n";
}

/**
 * The YAML feed that electron-updater reads on Windows: the latest version and its installer, with the installer's
 * SHA-512 in base64, which electron-updater checks the download against.
 */
export function windowsFeed(
    { version, date, notes }: FeedDetails,
    setupUrl: string,
    sha512: string,
    size: number,
): string {
    // JSON strings are YAML strings too, with the same escapes
    const lines = [
        `version: ${JSON.stringify(version)}`,
        "files:",
        `  - url: ${JSON.stringify(setupUrl)}`,
        `    sha512: ${JSON.stringify(sha512)}`,
        `    size: ${size}`,
        `path: ${JSON.stringify(setupUrl)}`,
        `sha512: ${JSON.stringify(sha512)}`,
        `releaseDate: ${JSON.stringify(date)}`,
        `releaseName: ${JSON.stringify(version)}`,
    ];
    if (notes) lines.push(`releaseNotes: ${JSON.stringify(notes)}`);
    return lines.join("\n") + "\n";
}

function sha512Base64(file: string): string {
    return createHash("sha512").update(fs.readFileSync(file)).digest("base64");
}

/**
 * Writes the feeds of the release in `dir` next to its files and returns their names. Throws if a file they point at
 * is missing, unless the files are under `fileBase`, for a test, which has feeds only for the files it has.
 */
export function writeFeeds(dir: string, details: FeedDetails, fileBase?: string): string[] {
    const files = releaseFiles(details.version);
    const has = (file: string): boolean => fs.existsSync(path.join(dir, file));
    const needed = [files.macZip.arm64, files.macZip.x86_64, files.windowsSetup];
    const missing = needed.filter((file) => !has(file));
    if (!fileBase && missing.length > 0) throw new Error(`Missing from ${dir}: ${missing.join(", ")}`);
    const url = (file: string): string => (fileBase ? `${fileBase}${file}` : releaseFileUrl(details.version, file));

    const written: string[] = [];
    for (const arch of ["arm64", "x86_64"] as const) {
        if (!has(files.macZip[arch])) continue;
        fs.writeFileSync(path.join(dir, macFeedAsset(arch)), macFeed(details, url(files.macZip[arch])));
        written.push(macFeedAsset(arch));
    }
    if (has(files.windowsSetup)) {
        const setup = path.join(dir, files.windowsSetup);
        const feed = windowsFeed(details, url(files.windowsSetup), sha512Base64(setup), fs.statSync(setup).size);
        fs.writeFileSync(path.join(dir, WINDOWS_FEED_ASSET), feed);
        written.push(WINDOWS_FEED_ASSET);
    }
    return written;
}

/**
 * Signs each file with minisign, as `<file>.minisig`, asking for the key's password once, and checks every signature
 * against the public key the app has. Throws when minisign fails or a signature doesn't check out.
 */
export function signFiles(dir: string, files: string[], secretKey: string, publicKeyFile: string): string[] {
    const run = (args: string[], quiet: boolean): void => {
        const result = spawnSync("minisign", args, { cwd: dir, stdio: quiet ? "pipe" : "inherit" });
        if (result.error) throw result.error;
        if (result.status !== 0) throw new Error(`minisign ${args[0]} failed: ${result.stderr ?? ""}`.trim());
    };
    run(["-S", "-s", secretKey, "-m", ...files], false);
    for (const file of files) run(["-V", "-q", "-p", publicKeyFile, "-m", file], true);
    return files.map((file) => `${file}.minisig`);
}

/**
 * Writes the feeds of the release in `dir` and signs its files, with the installer's blockmap if electron-builder made
 * one, and returns what to attach. Throws naming every missing file before it writes or signs anything.
 */
export function prepareRelease(
    dir: string,
    details: FeedDetails,
    secretKey: string,
    publicKeyFile: string,
): { assets: string[]; signatures: string[]; feeds: string[] } {
    const files = releaseFiles(details.version);
    const blockmap = `${files.windowsSetup}.blockmap`;
    const assets = [
        files.macDmg,
        files.macZip.arm64,
        files.macZip.x86_64,
        files.windowsSetup,
        ...(fs.existsSync(path.join(dir, blockmap)) ? [blockmap] : []),
        files.windowsZip,
        files.deb,
        files.tarGz,
    ];
    const missing = assets.filter((file) => !fs.existsSync(path.join(dir, file)));
    if (missing.length > 0) throw new Error(`Missing from ${dir}: ${missing.join(", ")}`);

    const feeds = writeFeeds(dir, details);
    const signatures = signFiles(dir, assets, secretKey, publicKeyFile);
    return { assets, signatures, feeds };
}

/** The command that puts the release's deb in the apt repository, for whoever has a token to upload packages. */
export function aptUploadCommand(debPath: string): string {
    const upload = `${APT_REPOSITORY}/pool/${APT_DISTRIBUTION}/${APT_COMPONENT}/upload`;
    return `curl --user <forgejo-user>:<token> --upload-file ${JSON.stringify(debPath)} ${upload}`;
}

function readVersion(packageJson: string): string {
    return JSON.parse(fs.readFileSync(packageJson, "utf8")).version;
}

function main(): void {
    const { positionals, values } = parseArgs({
        allowPositionals: true,
        options: { "notes": { type: "string" }, "file-base": { type: "string" }, "minisign-key": { type: "string" } },
    });
    const [dir] = positionals;
    if (!dir) {
        throw new Error(
            "Usage: release.ts <release directory> [--notes <text file>] [--minisign-key <file>] [--file-base <URL>]",
        );
    }

    const desktopDir = path.join(import.meta.dirname, "..");
    const version = readVersion(path.join(desktopDir, "package.json"));
    const webVersion = readVersion(path.join(desktopDir, "..", "web", "package.json"));
    if (webVersion !== version) throw new Error(`The web app is ${webVersion} and the desktop app ${version}`);
    checkReleaseVersion(version);

    const notes = values.notes ? fs.readFileSync(values.notes, "utf8").trim() : undefined;
    const details = { version, date: new Date().toISOString(), notes };
    const fileBase = values["file-base"];
    if (fileBase) {
        const feeds = writeFeeds(dir, details, fileBase);
        console.log(`Wrote ${feeds.join(", ")} for a test, pointing at ${fileBase}`);
        return;
    }

    const secretKey = values["minisign-key"] ?? path.join(os.homedir(), ".minisign", "telement.key");
    const { assets, signatures, feeds } = prepareRelease(dir, details, secretKey, MINISIGN_PUBLIC_KEY_FILE);

    console.log(`Signed ${assets.length} files and wrote the feeds of ${version}: ${feeds.join(", ")}`);
    console.log(`\nAttach to the release telement-v${version}, the feeds last, so that no feed names a missing file:`);
    for (const file of [...assets, ...signatures, ...feeds]) console.log(`  ${file}`);
    console.log("\nOnce the release is published, .forgejo/workflows/apt.yml puts the deb in apt; by hand it is:");
    console.log(`  ${aptUploadCommand(path.join(dir, releaseFiles(version).deb))}`);
}

if (fs.realpathSync(process.argv[1]) === import.meta.filename) main();
