/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { GenericProvider } from "electron-updater/out/providers/GenericProvider.js";
import { findFile } from "electron-updater/out/providers/Provider.js";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
    aptUploadCommand,
    checkReleaseVersion,
    macFeed,
    prepareRelease,
    releaseFiles,
    releaseFileUrl,
    signFiles,
    windowsFeed,
    writeFeeds,
} from "../../telement/release.ts";
import { updateFeedUrl, WINDOWS_CHANNEL, WINDOWS_FEED_ASSET } from "./updateFeed.js";

const DATE = "2026-12-08T12:00:00.000Z";

const hasMinisign = spawnSync("minisign", ["-v"]).status === 0;

/**
 * Where releases up to 1.12.37-1 look for their feeds: the latest release's. Later ones ask Forgejo's API for the
 * latest release and check signatures, but those older installs update only through the feeds, which every release
 * therefore keeps until nobody runs them. It is the repository's address before it moved, built into those installs,
 * which reach telement/telement-desktop through Forgejo's redirect.
 */
const LEGACY_FEED_BASE = "https://git.hloth.dev/valegram/telement/releases/download/latest/";

/**
 * Reads a Windows feed as electron-updater does, from the URL the app asks for, and returns the update it finds and
 * where it would download the installer from.
 */
async function readWindowsFeed(feed: string): Promise<{ requested: string; version: string; installer: string }> {
    let requested = "";
    const executor = {
        request: async (options: { protocol?: string; hostname?: string; path?: string }) => {
            requested = `${options.protocol}//${options.hostname}${options.path}`;
            return feed;
        },
    };
    const updater = { channel: null, isAddNoCacheQuery: false };
    const { url } = updateFeedUrl(LEGACY_FEED_BASE, "win32", "x64")!;
    const provider = new GenericProvider({ provider: "generic", url, channel: WINDOWS_CHANNEL }, updater as never, {
        executor: executor as never,
        platform: "win32",
        isUseMultipleRangeRequest: false,
    });
    const info = await provider.getLatestVersion();
    const installer = findFile(provider.resolveFiles(info), "exe")!;
    return { requested, version: info.version, installer: installer.url.href };
}

describe("release", () => {
    describe("version", () => {
        it.each(["1.12.37-1", "1.12.37-2", "1.13.0-10"])("takes %s", (version) => {
            expect(() => checkReleaseVersion(version)).not.toThrow();
        });

        // The updaters rank 1.12.37 above 1.12.37-2 and would never update to the second release on it
        it.each(["1.12.37", "1.12.37-0", "1.12.37-rc.0", "v1.12.37-1"])("refuses %s", (version) => {
            expect(() => checkReleaseVersion(version)).toThrow(/numbered on Element's version from 1/);
        });
    });

    it("points at a file of the release itself, which a newer release doesn't replace", () => {
        expect(releaseFileUrl("1.12.37-1", "telement-v1.12.37-1-macos-arm64.zip")).toBe(
            "https://git.hloth.dev/telement/telement-desktop/releases/download/telement-v1.12.37-1/telement-v1.12.37-1-macos-arm64.zip",
        );
    });

    it("gives Squirrel.Mac the latest version and its zip, under its own version", () => {
        const feed = JSON.parse(macFeed({ version: "1.12.37-1", date: DATE, notes: "- Custom emoji" }, "https://z"));
        expect(feed).toEqual({
            currentRelease: "1.12.37-1",
            releases: [
                {
                    version: "1.12.37-1",
                    updateTo: {
                        version: "1.12.37-1",
                        name: "1.12.37-1",
                        url: "https://z",
                        pub_date: DATE,
                        notes: "- Custom emoji",
                    },
                },
            ],
        });
    });

    it("gives electron-updater the latest version and its installer, where the app looks for them", async () => {
        const setupUrl = releaseFileUrl("1.12.37-1", "telement-v1.12.37-1-windows-x86_64-setup.exe");
        const feed = windowsFeed({ version: "1.12.37-1", date: DATE, notes: 'Line one\n"Two"' }, setupUrl, "c2hh", 42);
        expect(await readWindowsFeed(feed)).toEqual({
            requested: "https://git.hloth.dev/valegram/telement/releases/download/latest/telement-windows-x86_64.yml",
            version: "1.12.37-1",
            installer: setupUrl,
        });
    });

    it("prints the upload of the deb to the stable main component of the apt repository, without a token", () => {
        expect(aptUploadCommand("/r/telement-v1.12.37-1-linux-x86_64.deb")).toBe(
            'curl --user <forgejo-user>:<token> --upload-file "/r/telement-v1.12.37-1-linux-x86_64.deb" ' +
                "https://git.hloth.dev/api/packages/telement/debian/pool/stable/main/upload",
        );
    });

    describe("writeFeeds", () => {
        let dir: string;
        const files = releaseFiles("1.12.37-1");

        beforeEach(() => {
            dir = fs.mkdtempSync(path.join(os.tmpdir(), "telement-release-"));
        });

        afterEach(() => {
            fs.rmSync(dir, { recursive: true });
        });

        it("writes a feed for each Mac architecture and one for Windows, with the installer's size and SHA-512", async () => {
            for (const file of [files.macZip.arm64, files.macZip.x86_64]) fs.writeFileSync(path.join(dir, file), file);
            fs.writeFileSync(path.join(dir, files.windowsSetup), "installer");

            const written = writeFeeds(dir, { version: "1.12.37-1", date: DATE });

            expect(written).toEqual(["telement-macos-arm64.json", "telement-macos-x86_64.json", WINDOWS_FEED_ASSET]);
            for (const arch of ["arm64", "x86_64"] as const) {
                const feed = JSON.parse(fs.readFileSync(path.join(dir, `telement-macos-${arch}.json`), "utf8"));
                expect(feed.releases[0].updateTo.url).toBe(releaseFileUrl("1.12.37-1", files.macZip[arch]));
            }
            const windows = fs.readFileSync(path.join(dir, WINDOWS_FEED_ASSET), "utf8");
            const sha512 = createHash("sha512").update("installer").digest("base64");
            expect(windows).toContain(`    sha512: "${sha512}"\n    size: 9\n`);
            expect((await readWindowsFeed(windows)).installer).toBe(releaseFileUrl("1.12.37-1", files.windowsSetup));
        });

        // To test an update before it's published, from a local server
        it("points a test's feeds at the files under another URL, and writes feeds only for the files there", () => {
            fs.writeFileSync(path.join(dir, files.macZip.arm64), "");

            const written = writeFeeds(dir, { version: "1.12.37-1", date: DATE }, "http://localhost:8765/");

            expect(written).toEqual(["telement-macos-arm64.json"]);
            const feed = JSON.parse(fs.readFileSync(path.join(dir, "telement-macos-arm64.json"), "utf8"));
            expect(feed.releases[0].updateTo.url).toBe(`http://localhost:8765/${files.macZip.arm64}`);
        });

        it("names the files it lacks", () => {
            fs.writeFileSync(path.join(dir, files.macZip.arm64), "");
            expect(() => writeFeeds(dir, { version: "1.12.37-1", date: DATE })).toThrow(
                `Missing from ${dir}: ${files.macZip.x86_64}, ${files.windowsSetup}`,
            );
        });
    });

    describe("prepareRelease", () => {
        let dir: string;
        const files = releaseFiles("1.12.37-1");
        const updateFiles = [files.macZip.arm64, files.macZip.x86_64, files.windowsSetup];

        beforeEach(() => {
            dir = fs.mkdtempSync(path.join(os.tmpdir(), "telement-release-"));
            for (const file of updateFiles) fs.writeFileSync(path.join(dir, file), file);
        });

        afterEach(() => {
            fs.rmSync(dir, { recursive: true });
        });

        it("names every file the release lacks before it writes a feed or signs anything", () => {
            expect(() =>
                prepareRelease(dir, { version: "1.12.37-1", date: DATE }, path.join(dir, "absent.key"), "absent.pub"),
            ).toThrow(`Missing from ${dir}: ${files.macDmg}, ${files.windowsZip}, ${files.deb}, ${files.tarGz}`);
            expect(fs.readdirSync(dir).sort()).toEqual([...updateFiles].sort());
        });

        it.skipIf(!hasMinisign)("signs every file, the blockmap too, and writes the feeds", () => {
            spawnSync("minisign", ["-G", "-W", "-f", "-p", "test.pub", "-s", "test.key"], { cwd: dir });
            const blockmap = `${files.windowsSetup}.blockmap`;
            for (const file of [files.macDmg, blockmap, files.windowsZip, files.deb, files.tarGz]) {
                fs.writeFileSync(path.join(dir, file), file);
            }

            const { assets, signatures, feeds } = prepareRelease(
                dir,
                { version: "1.12.37-1", date: DATE },
                path.join(dir, "test.key"),
                path.join(dir, "test.pub"),
            );

            expect(assets).toEqual([
                files.macDmg,
                files.macZip.arm64,
                files.macZip.x86_64,
                files.windowsSetup,
                blockmap,
                files.windowsZip,
                files.deb,
                files.tarGz,
            ]);
            expect(signatures).toEqual(assets.map((file) => `${file}.minisig`));
            expect(feeds).toEqual(["telement-macos-arm64.json", "telement-macos-x86_64.json", WINDOWS_FEED_ASSET]);
            for (const file of [...signatures, ...feeds]) expect(fs.existsSync(path.join(dir, file))).toBe(true);
        });
    });

    describe("signFiles", () => {
        let dir: string;

        beforeEach(() => {
            dir = fs.mkdtempSync(path.join(os.tmpdir(), "telement-sign-"));
            // A key without a password, made for this test only
            spawnSync("minisign", ["-G", "-W", "-f", "-p", "test.pub", "-s", "test.key"], { cwd: dir });
            fs.writeFileSync(path.join(dir, "a.zip"), "a");
            fs.writeFileSync(path.join(dir, "b.exe"), "b");
        });

        afterEach(() => {
            fs.rmSync(dir, { recursive: true });
        });

        it.skipIf(!hasMinisign)("signs each file under its own name and checks it against the public key", () => {
            const key = path.join(dir, "test.key");
            expect(signFiles(dir, ["a.zip", "b.exe"], key, path.join(dir, "test.pub"))).toEqual([
                "a.zip.minisig",
                "b.exe.minisig",
            ]);
            expect(fs.readFileSync(path.join(dir, "b.exe.minisig"), "utf8")).toContain("\tfile:b.exe\t");
        });

        it.skipIf(!hasMinisign)("throws when the signatures aren't the public key's", () => {
            fs.renameSync(path.join(dir, "test.pub"), path.join(dir, "first.pub"));
            spawnSync("minisign", ["-G", "-W", "-f", "-p", "other.pub", "-s", "other.key"], { cwd: dir });
            expect(() => signFiles(dir, ["a.zip"], path.join(dir, "other.key"), path.join(dir, "first.pub"))).toThrow(
                "minisign -V failed",
            );
        });
    });
});
