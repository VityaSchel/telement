/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type LinuxPackager } from "app-builder-lib";
import { LinuxTargetHelper } from "app-builder-lib/out/targets/LinuxTargetHelper.js";
import { type AfterPackContext, Arch } from "electron-builder";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { TARGETS } from "../../telement/native.ts";
import { MEDIA_HELPER_CRATE, rustPackages } from "../../telement/notices/rustPackages.ts";
import { configureTelementPackaging, NATIVE_BIN_DIR_VARIABLE } from "../../telement/packaging.ts";
import { lastCabinet, WINDOWS_RUNTIME_FILE } from "../../telement/windowsRuntime.ts";
import { helperBinFolder, helperFileName } from "./mediaHelper.ts";

const desktopDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const variantDir = path.join(desktopDir, "telement", "release");

interface Variant {
    appId: string;
    productName: string;
    description: string;
    protocols: string[];
}

type Config = Record<string, unknown> & {
    oidc_metadata: Record<string, string | undefined> & { client_uri: string };
};

/** The parts of the electron-builder configuration that the tests check. */
interface PackagingConfig {
    extraMetadata: { name: string; productName: string; description: string; desktopName: string };
    extraResources: { from?: string; to?: string; filter?: string[] }[];
    protocols: { name: string; schemes: string[] };
    mac: { extendInfo: Record<string, unknown> };
    dmg: { format: string };
    toolsets: { nsis: string };
    win: { publish: { provider: string; url: string; channel: string } };
    linux: { executableName: string; extraFiles: { from: string; to: string }[] };
    deb: { depends: string[]; recommends: string[]; synopsis: string; fpm: string[] };
}

/** The least configuration that Telement's packaging changes, shaped like upstream's. */
function minimalPackagingConfig(): Parameters<typeof configureTelementPackaging>[0] {
    return {
        extraMetadata: { name: "name", productName: "Name", description: "Description" },
        linux: {},
        deb: { fpm: [] },
    };
}

function readText(...pathInDesktop: string[]): string {
    return fs.readFileSync(path.join(desktopDir, ...pathInDesktop), "utf8");
}

function readJson<T>(fileName: string): T {
    return JSON.parse(readText("telement", "release", fileName));
}

/**
 * Loads and validates electron-builder's configuration of the variant, as a build does.
 * It reads files relative to the working directory, which a worker thread can't change, so this runs a process.
 */
function loadPackagingConfig(): PackagingConfig {
    const script = `
        import { getConfig, validateConfiguration } from "app-builder-lib/out/util/config/config.js";
        const config = await getConfig(process.cwd(), null, null);
        await validateConfiguration(config, { isEnabled: false, add() {} });
        process.stdout.write("\\n" + JSON.stringify(config));
    `;
    const output = execFileSync(process.execPath, ["--input-type=module", "--eval", script], {
        cwd: desktopDir,
        env: { ...process.env, VARIANT_PATH: path.join(variantDir, "build.json") },
        encoding: "utf8",
    });
    return JSON.parse(output.slice(output.lastIndexOf("\n")));
}

const BUILT_PLATFORMS = [
    ["darwin", "arm64"],
    ["darwin", "x64"],
    ["win32", "x64"],
    ["linux", "x64"],
] as const;

/** A folder with stand-ins for the media helper's builds, which packing needs, for every platform the tests pack. */
function makeNativeBinDir(): string {
    const binDir = fs.mkdtempSync(path.join(os.tmpdir(), "native-bin-"));
    const platforms = ["darwin", "linux", "win32"] as const;
    for (const [platform, arch] of platforms.flatMap(
        (platform) =>
            [
                [platform, "x64"],
                [platform, "arm64"],
            ] as const,
    )) {
        const helper = path.join(binDir, helperBinFolder(platform, arch), helperFileName(platform));
        fs.mkdirSync(path.dirname(helper), { recursive: true });
        fs.writeFileSync(helper, `helper for ${platform}-${arch}`);
    }
    fs.writeFileSync(path.join(binDir, helperBinFolder("win32", "x64"), WINDOWS_RUNTIME_FILE), "runtime");
    return binDir;
}

/** An app that electron-builder has packed, as it describes it to `afterPack`. */
interface PackedApp {
    platform: "darwin" | "linux" | "win32";
    arch: "x64" | "arm64" | "universal";
    /** The architectures of the whole build, as given to electron-builder. */
    builtArchs: string[];
}

const SEARCH_MODULES = ["darwin-arm64", "darwin-x64", "linux-arm64", "linux-x64", "win32-arm64", "win32-x64"].map(
    (platform) => `seshat-${platform}`,
);

/**
 * Runs the variant's afterPack on apps that hold every platform's search module, as electron-builder runs it on each app
 * it has packed, and lists the search modules left in each. It runs a process for the reason `loadPackagingConfig` does.
 */
function listSearchModulesAfterPacking(apps: PackedApp[]): string[][] {
    const script = `
        import fs from "node:fs";
        import os from "node:os";
        import path from "node:path";
        import { Arch } from "electron-builder";
        import { getConfig } from "app-builder-lib/out/util/config/config.js";
        const config = await getConfig(process.cwd(), null, null);
        const results = [];
        for (const { platform, arch, builtArchs } of ${JSON.stringify(apps)}) {
            const appOutDir = fs.mkdtempSync(path.join(os.tmpdir(), "packed-"));
            const modulesDir = path.join(appOutDir, "resources", "app.asar.unpacked", "node_modules", "@matrix-org");
            for (const name of ${JSON.stringify(SEARCH_MODULES)}) fs.mkdirSync(path.join(modulesDir, name), { recursive: true });
            const target = { nodeName: platform };
            const packager = {
                platform: target,
                appInfo: { productFilename: "Telement" },
                packagerOptions: { targets: new Map([[target, new Map(builtArchs.map((name) => [Arch[name], []]))]]) },
                getResourcesDir: (dir) => path.join(dir, "resources"),
            };
            await config.afterPack({ electronPlatformName: platform, arch: Arch[arch], appOutDir, packager, targets: [] });
            results.push(fs.readdirSync(modulesDir).sort());
            fs.rmSync(appOutDir, { recursive: true });
        }
        process.stdout.write("\\n" + JSON.stringify(results));
    `;
    const binDir = makeNativeBinDir();
    try {
        const output = execFileSync(process.execPath, ["--input-type=module", "--eval", script], {
            cwd: desktopDir,
            env: {
                ...process.env,
                VARIANT_PATH: path.join(variantDir, "build.json"),
                [NATIVE_BIN_DIR_VARIABLE]: binDir,
            },
            encoding: "utf8",
        });
        return JSON.parse(output.slice(output.lastIndexOf("\n")));
    } finally {
        fs.rmSync(binDir, { recursive: true });
    }
}

/** Generates the desktop file the deb installs, as electron-builder does when building it. */
function generateDebDesktopFile(packaging: PackagingConfig): Promise<string> {
    const { extraMetadata, linux, deb } = packaging;
    const packager = {
        appInfo: { ...extraMetadata, sanitizedProductName: extraMetadata.productName },
        config: packaging,
        executableName: linux.executableName,
        fileAssociations: [],
        info: { metadata: extraMetadata },
        platformSpecificBuildOptions: linux,
    } as unknown as LinuxPackager;
    return new LinuxTargetHelper(packager).computeDesktopEntry({ ...linux, ...deb });
}

function isSameHostOrSubdomain(host: string, candidate: string): boolean {
    return candidate === host || candidate.endsWith(`.${host}`);
}

describe("Telement desktop variant", () => {
    const build = readJson<Variant>("build.json");
    const config = readJson<Config>("config.json");

    it("does not claim Element's identity or URL schemes", () => {
        expect(build.appId).toBe("dev.hloth.telement");
        expect(build.productName).toBe("Telement");
        expect(build.protocols).not.toContain("element");
        expect(build.protocols).not.toContain("io.element.desktop");
    });

    // Matrix OAuth 2.0 client registration rejects clients whose URIs break these rules,
    // which would stop users from logging in to servers that use it.
    describe("OAuth client metadata", () => {
        const clientUri = new URL(config.oidc_metadata.client_uri);

        it("uses an https client URI", () => {
            expect(clientUri.protocol).toBe("https:");
        });

        it("uses a URL scheme prefixed with the client URI host in reverse-DNS notation", () => {
            const reversedHost = clientUri.hostname.split(".").reverse();
            const schemeParts = build.protocols[0].split(".");
            expect(schemeParts.slice(0, reversedHost.length)).toEqual(reversedHost);
        });

        it.each(["logo_uri", "tos_uri", "policy_uri"])("hosts %s on the client URI's host or a subdomain", (key) => {
            const uri = config.oidc_metadata[key];
            if (uri === undefined) return;
            const parsed = new URL(uri);
            expect(parsed.protocol).toBe("https:");
            expect(isSameHostOrSubdomain(clientUri.hostname, parsed.hostname)).toBe(true);
        });

        it("does not fall back to Element's terms or privacy links", () => {
            expect(config.terms_and_conditions_links).toBeUndefined();
            expect(config.privacy_policy_url).toBeUndefined();
        });
    });

    it("shows Telement's logo instead of Element's on the login page", () => {
        const branding = config.branding as Record<string, string> | undefined;
        expect(branding?.auth_header_logo_url).toBe("vector-icons/1024.png");
        expect(branding?.logo_link_url).toBe(config.oidc_metadata.client_uri);
    });

    it("does not use Element's map_style_url", () => {
        expect(config.map_style_url).toBeUndefined();
    });

    it("takes updates from Telement's releases, not Element's", () => {
        expect(config.update_base_url).toMatch(/^https:\/\/git\.hloth\.dev\/valegram\/telement\/releases\//);
    });

    it("names the homeserver matrix.org even when an offline start can't look it up, like Element's config", () => {
        expect(config.default_server_name).toBe("matrix.org");
        expect(config.default_server_config).toEqual({
            "m.homeserver": { base_url: "https://matrix-client.matrix.org" },
            "m.identity_server": { base_url: "https://vector.im" },
        });
    });

    // A key in the repository would be used by every fork and copy, which share its quota of searches
    describe("GIPHY key", () => {
        it("isn't in the config that git has", () => {
            expect(config.giphy).toBeUndefined();
            expect(readText("telement", "release", "config.json")).not.toMatch(/giphy|api_key/i);
        });

        it("is added at build time from a file that git ignores", () => {
            const localConfig = "telement/release/config.local.json";
            const ignored = execFileSync("git", ["check-ignore", localConfig], { cwd: desktopDir });
            expect(ignored.toString().trim()).toBe(localConfig);
            expect(readText("telement", "build.sh")).toContain(
                'node "$desktop_dir/telement/webapp.ts" config "$desktop_dir/telement/release" "$desktop_dir/webapp/config.json"',
            );
        });
    });

    describe("packaging", () => {
        let packaging: PackagingConfig;

        beforeAll(() => {
            packaging = loadPackagingConfig();
        });

        // Ubuntu 24.04 has no package named libasound2, only ones that provide it, of which apt picks OSS's emulation
        // of ALSA when none is installed. The app exits with it, as it lacks symbols the app needs.
        it("depends on ALSA's own library by its current name first", () => {
            expect(packaging.deb.depends).toContain("libasound2t64 | libasound2");
            expect(packaging.deb.depends).not.toContain("libasound2");
        });

        it("does not recommend the keyring of Element's apt repository", () => {
            expect(packaging.deb.recommends).toEqual([]);
        });

        // Package lists show only the synopsis. Debian's policy limits it to one line of under 80 characters, which
        // shouldn't repeat the package's name.
        it("has a synopsis of its own, not the variant's description, which names the app", () => {
            expect(packaging.deb.synopsis).toMatch(/^.{1,79}$/);
            expect(packaging.deb.synopsis).not.toContain(build.productName);
        });

        it("has a longer description under the synopsis, in lines of under 80 characters", () => {
            const { fpm } = packaging.deb;
            const [synopsis, ...description] = fpm[fpm.lastIndexOf("--description") + 1].split("\n");
            expect(synopsis).toBe(packaging.deb.synopsis);
            expect(description.length).toBeGreaterThan(0);
            for (const line of description) expect(line).toMatch(/^\S.{0,78}$/);
            expect(description.join(" ")).toMatch(/^Telement is .*\.$/);
        });

        describe("version of the deb", () => {
            function debVersion(version?: string): string | undefined {
                const config = minimalPackagingConfig();
                config.extraMetadata.version = version;
                configureTelementPackaging(config);
                const { fpm } = config.deb;
                if (!fpm.includes("--version")) return undefined;
                return `${fpm[fpm.lastIndexOf("--version") + 1]}-${fpm[fpm.lastIndexOf("--iteration") + 1]}`;
            }

            // electron-builder would write 1.12.36~2, which apt sorts before 1.12.36 and wouldn't upgrade to
            it("takes the number of another release on an upstream version as the Debian revision, sorted after it", () => {
                expect(debVersion("1.12.36-2")).toBe("1.12.36-2");
            });

            it("is left to electron-builder for a release of an upstream version", () => {
                expect(debVersion("1.12.36")).toBeUndefined();
            });

            it("comes from package.json when the build sets none", () => {
                const { version } = JSON.parse(readText("package.json"));
                expect(debVersion() ?? version).toBe(version);
            });
        });

        describe("license", () => {
            const { license } = JSON.parse(readText("package.json")) as { license: string };
            const licenseText = "LICENSE-AGPL-3.0";
            const copyrightNotice = readText("telement", "release", "COPYRIGHT");
            const diffDomNotice = copyrightNotice.split("\n\n").find((text) => text.includes("diff-dom")) ?? "";
            const readme = readText("../../README.md");

            it("ships its text only, and the copyright notice, next to the app's own resources", () => {
                expect(packaging.extraResources).toEqual(
                    expect.arrayContaining([
                        { filter: expect.arrayContaining(["webapp.asar"]) },
                        { from: "telement/release/COPYRIGHT", to: "COPYRIGHT" },
                        { from: `../../${licenseText}`, to: licenseText },
                    ]),
                );
                const texts = packaging.extraResources.map(({ to }) => to).filter((to) => to?.startsWith("LICENSE"));
                expect(texts).toEqual([licenseText]);
                expect(readText(`../../${licenseText}`)).toContain("GNU AFFERO GENERAL PUBLIC LICENSE");
            });

            it("puts the copyright notice where Debian expects it, after fpm's options, which end at the first file", () => {
                expect(packaging.deb.fpm.at(-1)).toBe(
                    "telement/release/COPYRIGHT=/usr/share/doc/telement-desktop/copyright",
                );
            });

            it("names in the copyright notice every copyright holder the README names", () => {
                const copyrightLines = readme.match(/^Copyright .*?(?=(<br>)?$)/gm);
                expect(copyrightLines).toHaveLength(4);
                for (const line of copyrightLines!) {
                    expect(copyrightNotice).toContain(`${line}\n`);
                }
            });

            it("is AGPL-3.0-only in the package metadata, and the same in the copyright notice", () => {
                expect(license).toBe("AGPL-3.0-only");
                const spdxLines = copyrightNotice.match(/^SPDX-License-Identifier: .*$/gm);
                expect(spdxLines).toEqual([`SPDX-License-Identifier: ${license}`]);
            });

            it.each([
                ["copyright notice", copyrightNotice.replace(diffDomNotice, "")],
                ["README", readme],
            ])("is the only one the %s names for Telement, along with the file of its text", (_name, statement) => {
                const licenseIds = statement.match(/\bA?GPL-[\d.]+(-only|-or-later)/g);
                const licenseTexts = statement.match(/\bLICENSE-[\w.-]*\w/g);

                expect(new Set(licenseIds)).toEqual(new Set([license]));
                expect(new Set(licenseTexts)).toEqual(new Set([licenseText]));
                expect(statement).toContain("GNU Affero General Public License");
                expect(statement).not.toContain("GNU General Public License");
            });

            describe("notices of third parties", () => {
                const notices = "THIRD-PARTY-NOTICES.txt";
                const generatedNotices = `telement/release/${notices}`;

                afterEach(() => {
                    vi.restoreAllMocks();
                });

                it("are shipped next to the app's own resources", () => {
                    expect(packaging.extraResources).toContainEqual({ from: generatedNotices, to: notices });
                });

                it("are named in the copyright notice", () => {
                    expect(copyrightNotice).toContain(notices);
                });

                it("are generated for the web app that is packed, which this ends if it can't", () => {
                    const commands = readText("telement", "build.sh").split("\n");
                    const generation = commands.indexOf("node telement/notices/generate.ts");
                    expect(commands).toContain("set -eu");
                    expect(commands.findIndex((command) => command.includes("/webapp/config.json"))).toBeLessThan(
                        generation,
                    );
                    // Only the source maps, which the notices are found through, are deleted before packing
                    const packing = commands.indexOf("pnpm run asar-webapp");
                    expect(packing).toBeGreaterThan(generation);
                    expect(commands.slice(generation + 1, packing).filter((line) => !line.startsWith("#"))).toEqual([
                        "node telement/webapp.ts remove-source-maps webapp",
                    ]);
                    // In the container that builds Linux packages, it's there as part of the repository's directory
                    expect(readText("scripts", "in-docker.sh")).toContain(" -v ${PWD}/../../:/project ");
                });

                it("aren't kept in git, as they're generated", () => {
                    const ignored = execFileSync("git", ["check-ignore", generatedNotices], { cwd: desktopDir });
                    expect(ignored.toString().trim()).toBe(generatedNotices);
                });

                it.each([true, false])("are needed for packing: %s", async (areGenerated) => {
                    const config = minimalPackagingConfig();
                    configureTelementPackaging(config);
                    const exists = vi.spyOn(fs, "existsSync").mockReturnValue(areGenerated);

                    const pack = async (): Promise<void> => (config.beforePack as () => Promise<void>)();
                    if (areGenerated) await expect(pack()).resolves.toBeUndefined();
                    else await expect(pack()).rejects.toThrow("build.sh");
                    expect(exists).toHaveBeenCalledWith(generatedNotices);
                });
            });

            // Required by section 4 of the LGPL, under which the web app bundles diff-dom
            describe("of diff-dom, which the web app bundles", () => {
                const diffDomDir = "../web/node_modules/diff-dom";
                const diffDom = JSON.parse(readText(diffDomDir, "package.json")) as { license: string };
                const ownText = "telement/release/LICENSE-LGPL-3.0";
                const supplementedText = "../../LICENSE-GPL-3.0";

                it("ships its text, and that of the GPL it supplements, apart from the text of Telement's license", () => {
                    expect(packaging.extraResources).toEqual(
                        expect.arrayContaining([
                            { from: ownText, to: "THIRD-PARTY-LICENSES/LICENSE-LGPL-3.0" },
                            { from: supplementedText, to: "THIRD-PARTY-LICENSES/LICENSE-GPL-3.0" },
                        ]),
                    );
                    expect(readText(ownText)).toBe(readText(diffDomDir, "LICENSE.txt"));
                    expect(readText(supplementedText)).toMatch(/^ +GNU GENERAL PUBLIC LICENSE\n +Version 3, /);
                });

                it("is named in the copyright notice, along with the files of the texts", () => {
                    expect(diffDomNotice).toContain(`(${diffDom.license})`);
                    expect(diffDomNotice.match(/\bLICENSE-L?GPL-[\w.-]*\w/g)).toEqual([
                        path.basename(ownText),
                        path.basename(supplementedText),
                    ]);
                    expect(diffDomNotice).toMatch(/\bTHIRD-PARTY-LICENSES\b/);
                });
            });
        });

        // electron-builder merges them into Electron's Info.plist, replacing its strings that only say the app needs them
        it("says what the camera and microphone are for when macOS asks to allow them", () => {
            expect(packaging.mac.extendInfo).toEqual({
                NSCameraUsageDescription: "Telement uses the camera for video messages and calls.",
                NSMicrophoneUsageDescription: "Telement uses the microphone for voice and video messages and calls.",
            });
        });

        it("compresses the disk image with LZFSE", () => {
            expect(packaging.dmg.format).toBe("ULFO");
        });

        // The default toolset's makensis for macOS is x86_64 only, and needs Rosetta on Apple silicon
        it("makes Windows installers with NSIS 3.12, whose makensis runs natively on either Mac architecture", () => {
            expect(packaging.toolsets.nsis).toBe("1.2.1");
        });

        // electron-updater finds its cache directory in the app-update.yml that the publish configuration makes
        // electron-builder write. The feed it names is the one updater.ts sets.
        it("has Windows installers check the feed of the latest release", () => {
            expect(packaging.win.publish).toEqual({
                provider: "generic",
                url: config.update_base_url,
                channel: "telement-windows-x86_64",
            });
        });

        // Seshat loads the build for the architecture that the app runs on, which is the app's own, also under Rosetta
        it("leaves in each app only the search module of its platform and architecture, or both Mac ones if universal", () => {
            const apps: PackedApp[] = [
                { platform: "darwin", arch: "arm64", builtArchs: ["arm64"] },
                { platform: "darwin", arch: "x64", builtArchs: ["x64"] },
                { platform: "darwin", arch: "arm64", builtArchs: ["x64", "arm64"] },
                { platform: "darwin", arch: "x64", builtArchs: ["universal"] },
                { platform: "darwin", arch: "universal", builtArchs: ["universal"] },
                { platform: "linux", arch: "x64", builtArchs: ["x64"] },
                { platform: "win32", arch: "arm64", builtArchs: ["arm64"] },
            ];
            expect(listSearchModulesAfterPacking(apps)).toEqual([
                ["seshat-darwin-arm64"],
                ["seshat-darwin-x64"],
                ["seshat-darwin-arm64"],
                ["seshat-darwin-arm64", "seshat-darwin-x64"],
                ["seshat-darwin-arm64", "seshat-darwin-x64"],
                ["seshat-linux-x64"],
                ["seshat-win32-arm64"],
            ]);
        });

        // pkcs11js loads a binary that is compiled on install for the system that installs it. The app runs without it.
        describe("pkcs11js", () => {
            const platforms = ["darwin", "linux", "win32"] as const;
            let binDir: string;

            beforeAll(() => {
                binDir = makeNativeBinDir();
                vi.stubEnv(NATIVE_BIN_DIR_VARIABLE, binDir);
            });

            afterAll(() => {
                vi.unstubAllEnvs();
                fs.rmSync(binDir, { recursive: true });
            });

            afterEach(() => {
                vi.restoreAllMocks();
            });

            it.each(platforms)(
                "keeps its binary only in apps for the platform of the system packing them: %s",
                async (host) => {
                    vi.spyOn(os, "platform").mockReturnValue(host);
                    const config = minimalPackagingConfig();
                    configureTelementPackaging(config);
                    const afterPack = config.afterPack as (context: AfterPackContext) => Promise<void>;

                    const appsWithPkcs11: string[] = [];
                    for (const platform of platforms) {
                        const appOutDir = fs.mkdtempSync(path.join(os.tmpdir(), "packed-"));
                        const unpackedDir = path.join(appOutDir, "app.asar.unpacked", "node_modules");
                        const binary = path.join(unpackedDir, "pkcs11js", "build", "Release", "pkcs11.node");
                        fs.mkdirSync(path.dirname(binary), { recursive: true });
                        fs.writeFileSync(binary, "");
                        const packager = { platform: {}, packagerOptions: {}, getResourcesDir: (dir: string) => dir };
                        await afterPack({
                            electronPlatformName: platform,
                            arch: Arch.x64,
                            appOutDir,
                            packager,
                        } as unknown as AfterPackContext);

                        if (fs.readdirSync(unpackedDir).includes("pkcs11js")) appsWithPkcs11.push(platform);
                        fs.rmSync(appOutDir, { recursive: true });
                    }
                    expect(appsWithPkcs11).toEqual([host]);
                },
            );
        });

        describe("media helper", () => {
            let binDir: string;

            beforeAll(() => {
                binDir = makeNativeBinDir();
            });

            afterAll(() => {
                vi.unstubAllEnvs();
                fs.rmSync(binDir, { recursive: true });
            });

            async function pack(platform: NodeJS.Platform, arch: Arch): Promise<string> {
                const config = minimalPackagingConfig();
                configureTelementPackaging(config);
                const afterPack = config.afterPack as (context: AfterPackContext) => Promise<void>;
                const appOutDir = fs.mkdtempSync(path.join(os.tmpdir(), "packed-"));
                const packager = { platform: {}, packagerOptions: {}, getResourcesDir: (dir: string) => dir };
                await afterPack({
                    electronPlatformName: platform,
                    arch,
                    appOutDir,
                    packager,
                } as unknown as AfterPackContext);
                return appOutDir;
            }

            it.each(BUILT_PLATFORMS)("puts the %s %s build in the resources, runnable", async (platform, arch) => {
                vi.stubEnv(NATIVE_BIN_DIR_VARIABLE, binDir);
                const appOutDir = await pack(platform, Arch[arch]);

                const helper = path.join(appOutDir, helperFileName(platform));
                expect(fs.readFileSync(helper, "utf8")).toBe(`helper for ${platform}-${arch}`);
                expect(fs.statSync(helper).mode & 0o111).toBe(0o111);
                fs.rmSync(appOutDir, { recursive: true });
            });

            it("is built for the targets whose crates the notices list, into the folders packing takes it from", () => {
                expect(Object.values(TARGETS).map(({ triple }) => triple)).toEqual(
                    rustPackages[MEDIA_HELPER_CRATE].targets,
                );
                expect(Object.keys(TARGETS)).toEqual(
                    BUILT_PLATFORMS.map(([platform, arch]) => helperBinFolder(platform, arch)),
                );
            });

            it("stops packing an app whose helper wasn't built, naming the command that builds it", async () => {
                vi.stubEnv(NATIVE_BIN_DIR_VARIABLE, path.join(binDir, "nothing"));

                await expect(pack("linux", Arch.arm64)).rejects.toThrow("Run telement/native.ts linux-arm64");
            });
        });

        describe("Windows runtime", () => {
            let binDir: string;

            beforeEach(() => {
                binDir = makeNativeBinDir();
                vi.stubEnv(NATIVE_BIN_DIR_VARIABLE, binDir);
            });

            afterEach(() => {
                vi.unstubAllEnvs();
                fs.rmSync(binDir, { recursive: true });
            });

            /** Packs an app with its platform's search module, and lists the files next to the module's. */
            async function packSearchModule(platform: NodeJS.Platform, folder: string): Promise<string[]> {
                const config = minimalPackagingConfig();
                configureTelementPackaging(config);
                const afterPack = config.afterPack as (context: AfterPackContext) => Promise<void>;
                const appOutDir = fs.mkdtempSync(path.join(os.tmpdir(), "packed-"));
                const moduleDir = path.join(appOutDir, "app.asar.unpacked", "node_modules", "@matrix-org", folder);
                fs.mkdirSync(moduleDir, { recursive: true });
                fs.writeFileSync(path.join(moduleDir, "index.node"), "");
                const packager = { platform: {}, packagerOptions: {}, getResourcesDir: (dir: string) => dir };
                try {
                    await afterPack({
                        electronPlatformName: platform,
                        arch: Arch.x64,
                        appOutDir,
                        packager,
                    } as unknown as AfterPackContext);
                    return fs.readdirSync(moduleDir).sort();
                } finally {
                    fs.rmSync(appOutDir, { recursive: true });
                }
            }

            it("is next to the search module on Windows only, where a clean system lacks it", async () => {
                expect(await packSearchModule("win32", "seshat-win32-x64")).toEqual(["index.node", "vcruntime140.dll"]);
                expect(await packSearchModule("linux", "seshat-linux-x64")).toEqual(["index.node"]);
            });

            it("stops packing a Windows app without it, naming the command that gets it", async () => {
                fs.rmSync(path.join(binDir, helperBinFolder("win32", "x64"), WINDOWS_RUNTIME_FILE));

                await expect(packSearchModule("win32", "seshat-win32-x64")).rejects.toThrow(
                    "Run telement/windowsRuntime.ts",
                );
            });

            it("comes from the last cabinet appended to Microsoft's installer", () => {
                const cabinet = (content: string): Buffer => {
                    const size = Buffer.alloc(4);
                    size.writeUInt32LE(12 + content.length);
                    return Buffer.concat([Buffer.from("MSCF\0\0\0\0", "latin1"), size, Buffer.from(content)]);
                };
                const last = cabinet("the packages");
                const program = Buffer.concat([
                    Buffer.from("MZ"),
                    cabinet("its user interface"),
                    last,
                    Buffer.from("the signature"),
                ]);

                expect(lastCabinet(program)).toEqual(last);
                expect(() => lastCabinet(Buffer.from("MZ"))).toThrow("No cabinet file");
            });
        });

        describe("tar.gz", () => {
            const desktopFile = "share/applications/telement-desktop.desktop";
            const icon = "share/icons/hicolor/512x512/apps/telement-desktop.png";

            function readTarballFile(to: string): Buffer {
                const { from } = packaging.linux.extraFiles.find((file) => file.to === to)!;
                return fs.readFileSync(path.join(desktopDir, from));
            }

            it("holds a desktop file, an icon and how to install them", () => {
                expect(packaging.linux.extraFiles.map(({ to }) => to)).toEqual(["install.txt", desktopFile, icon]);

                const pngSize = readTarballFile(icon).subarray(16, 24);
                expect([pngSize.readUInt32BE(0), pngSize.readUInt32BE(4)]).toEqual([512, 512]);

                const instructions = readTarballFile("install.txt").toString();
                expect(instructions).toContain(`~/.local/${desktopFile}\n`);
                expect(instructions).toContain("update-desktop-database ~/.local/share/applications\n");
            });

            it("has the deb's desktop file, with the variant's URL scheme, apart from the executable's directory", async () => {
                const content = readTarballFile(desktopFile).toString();
                expect(content).toContain(`\nMimeType=x-scheme-handler/${build.protocols[0]};\n`);

                const debDesktopFile = await generateDebDesktopFile(packaging);
                expect(debDesktopFile).toContain("\nExec=/opt/Telement/telement-desktop %U\n");
                expect(debDesktopFile).toContain(`\nComment=${build.description}\n`);
                expect(content).toBe(debDesktopFile.replace("/opt/Telement/", ""));
            });

            it("leaves the deb, which packs the same directory, without its files", () => {
                const { fpm } = packaging.deb;
                const excluded = fpm.filter((_, index) => fpm[index - 1] === "--exclude");
                expect(excluded).toEqual(["opt/Telement/install.txt", "opt/Telement/share"]);
            });
        });
    });
});
