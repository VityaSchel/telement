/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";

import {
    compareVersions,
    ForgejoUpdater,
    type ForgejoUpdaterOptions,
    helperVerifier,
    isInstalledByNsis,
    parseRelease,
    type VerifyFile,
} from "./forgejoUpdater.js";

const API = "https://git.hloth.dev/api/v1/repos/telement/telement-desktop/releases/latest";
const ZIP = "telement-v1.12.38-1-macos-arm64.zip";
const SETUP = "telement-v1.12.38-1-windows-x86_64-setup.exe";
const download = (name: string): string =>
    `https://git.hloth.dev/telement/telement-desktop/releases/download/t/${name}`;

/** Forgejo's answer for a release with these files, each a few bytes of its own name. */
function release(version: string, names: string[], extra: object = {}): object {
    return {
        tag_name: `telement-v${version}`,
        body: "Based on Element 1.12.38\n\n- Something new\n\n---\n\n<details>signature</details>",
        published_at: "2026-12-20T10:00:00Z",
        draft: false,
        prerelease: false,
        assets: names.map((name) => ({ name, browser_download_url: download(name), size: name.length })),
        ...extra,
    };
}

function fetchServing(latest: object | number): ReturnType<typeof vi.fn> {
    return vi.fn(async (url: string) => {
        if (url === API) {
            return typeof latest === "number" ? new Response("", { status: latest }) : Response.json(latest);
        }
        return new Response(path.basename(url));
    });
}

class FakeSquirrel extends EventEmitter {
    public feed?: Electron.FeedURLOptions;
    public downloaded?: string;
    public setFeedURL = vi.fn((options: Electron.FeedURLOptions) => (this.feed = options));
    public quitAndInstall = vi.fn();
    public getFeedURL = (): string => this.feed?.url ?? "";
    /** Reads the feed from the local server and downloads its zip, as Squirrel.Mac would. */
    public checkForUpdates = vi.fn(async () => {
        const feed = await (await fetch(this.feed!.url)).json();
        this.downloaded = await (await fetch(feed.releases[0].updateTo.url)).text();
        this.emit("update-downloaded");
    });
}

describe("ForgejoUpdater", () => {
    let dir: string;
    let verify: Mock<VerifyFile>;
    let squirrel: FakeSquirrel;
    let quit: Mock<() => void>;
    let spawnInstaller: Mock<(file: string, args: string[]) => ChildProcess>;

    function updater(
        fetchImpl: ReturnType<typeof vi.fn>,
        options: Partial<ForgejoUpdaterOptions> = {},
    ): ForgejoUpdater {
        const forgejo = new ForgejoUpdater({
            currentVersion: "1.12.37-1",
            platform: "darwin",
            arch: "arm64",
            downloadDir: () => dir,
            verify: () => verify,
            squirrel: squirrel as unknown as Electron.AutoUpdater,
            quit,
            fetch: fetchImpl as unknown as typeof fetch,
            spawnInstaller,
            ...options,
        });
        forgejo.setFeedURL({ url: API });
        return forgejo;
    }

    /** Checks for updates and resolves with the event that ends the check. */
    function check(forgejo: ForgejoUpdater): Promise<{ event: string; args: unknown[] }> {
        return new Promise((resolve) => {
            for (const event of ["update-not-available", "update-downloaded", "error"]) {
                forgejo.once(event, (...args: unknown[]) => resolve({ event, args }));
            }
            forgejo.checkForUpdates();
        });
    }

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "telement-updates-"));
        verify = vi.fn<VerifyFile>(async () => "timestamp:1\tfile:x\thashed");
        squirrel = new FakeSquirrel();
        quit = vi.fn<() => void>();
        spawnInstaller = vi.fn((_file: string, _args: string[]) => ({ unref: vi.fn() }) as unknown as ChildProcess);
    });

    afterEach(() => {
        fs.rmSync(dir, { recursive: true, force: true });
    });

    it("downloads a newer release's zip and signature, verifies them, then lets Squirrel take it from 127.0.0.1", async () => {
        const forgejo = updater(fetchServing(release("1.12.38-1", [ZIP, `${ZIP}.minisig`, SETUP])));
        const available = vi.fn();
        forgejo.on("update-available", available);

        const { event, args } = await check(forgejo);

        expect(event).toBe("update-downloaded");
        expect(args.slice(1)).toEqual([
            "Based on Element 1.12.38\n\n- Something new",
            "1.12.38-1",
            new Date("2026-12-20T10:00:00Z"),
            download(ZIP),
        ]);
        expect(available).toHaveBeenCalledOnce();
        expect(verify).toHaveBeenCalledWith(path.join(dir, ZIP), path.join(dir, `${ZIP}.minisig`), ZIP);
        expect(squirrel.feed).toEqual({
            url: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+\/feed\.json$/),
            serverType: "json",
        });
        expect(squirrel.downloaded).toBe(ZIP);

        forgejo.quitAndInstall();
        expect(squirrel.quitAndInstall).toHaveBeenCalledOnce();
    });

    it("installs nothing that doesn't verify, and deletes it", async () => {
        verify.mockRejectedValue(new Error("the update's signature is refused: The signature verification failed"));
        const forgejo = updater(fetchServing(release("1.12.38-1", [ZIP, `${ZIP}.minisig`])));

        const { event, args } = await check(forgejo);

        expect(event).toBe("error");
        expect(String(args[0])).toContain("refused");
        expect(fs.existsSync(dir)).toBe(false);
        expect(squirrel.checkForUpdates).not.toHaveBeenCalled();
        forgejo.quitAndInstall();
        expect(squirrel.quitAndInstall).not.toHaveBeenCalled();
    });

    it("refuses a release without a signature for this platform's file", async () => {
        const { event, args } = await check(updater(fetchServing(release("1.12.38-1", [ZIP]))));
        expect(event).toBe("error");
        expect(String(args[0])).toContain("no signed");
        expect(verify).not.toHaveBeenCalled();
    });

    it("refuses a file of another size than Forgejo lists", async () => {
        const answer = release("1.12.38-1", [ZIP, `${ZIP}.minisig`]) as { assets: { size: number }[] };
        answer.assets[0].size = 1;
        const { event, args } = await check(updater(fetchServing(answer)));
        expect(event).toBe("error");
        expect(String(args[0])).toContain("not 1");
        expect(verify).not.toHaveBeenCalled();
    });

    it.each([
        ["the same version", release("1.12.37-1", [ZIP])],
        ["an older version", release("1.12.36-3", [ZIP])],
        ["a prerelease", release("1.12.38-1", [ZIP], { prerelease: true })],
        ["a tag that isn't a release", release("1.12.38", [ZIP])],
        ["no release", 404],
    ])("finds nothing to update to in %s", async (_name, latest) => {
        const fetchImpl = fetchServing(latest);
        const { event } = await check(updater(fetchImpl));
        expect(event).toBe("update-not-available");
        expect(fetchImpl).toHaveBeenCalledOnce();
    });

    it("doesn't download a release it already has ready", async () => {
        const fetchImpl = fetchServing(release("1.12.38-1", [ZIP, `${ZIP}.minisig`]));
        const forgejo = updater(fetchImpl);
        await check(forgejo);
        // The check ends right after its last event
        await new Promise(setImmediate);
        fetchImpl.mockClear();

        expect((await check(forgejo)).event).toBe("update-not-available");
        expect(fetchImpl).toHaveBeenCalledOnce();
    });

    it("reports an error when the helper that checks signatures is missing", async () => {
        const forgejo = updater(fetchServing(release("1.12.38-1", [ZIP, `${ZIP}.minisig`])), { verify: () => null });
        const { event, args } = await check(forgejo);
        expect(event).toBe("error");
        expect(String(args[0])).toContain("media helper");
    });

    it("runs the Windows installer silently, starting the app again, once the app quits", async () => {
        const forgejo = updater(fetchServing(release("1.12.38-1", [SETUP, `${SETUP}.minisig`])), {
            platform: "win32",
            arch: "x64",
        });

        expect((await check(forgejo)).event).toBe("update-downloaded");
        expect(squirrel.checkForUpdates).not.toHaveBeenCalled();
        forgejo.quitAndInstall();

        expect(spawnInstaller).toHaveBeenCalledWith(path.join(dir, SETUP), ["--updated", "/S", "--force-run"]);
        expect(quit).toHaveBeenCalledOnce();
    });
});

describe("release versions", () => {
    it.each([
        ["1.12.38-1", "1.12.37-9", 1],
        ["1.12.37-10", "1.12.37-9", 1],
        ["1.13.0-1", "1.12.99-1", 1],
        ["1.12.37-1", "1.12.37-1", 0],
        ["1.12.37", "1.12.36-1", -1],
    ])("ranks %s against %s", (a, b, sign) => {
        expect(Math.sign(compareVersions(a, b))).toBe(sign);
    });

    it("reads the version from the tag and the notes above the signature", () => {
        expect(parseRelease(release("1.12.38-1", [ZIP]))).toMatchObject({
            version: "1.12.38-1",
            notes: "Based on Element 1.12.38\n\n- Something new",
        });
        expect(parseRelease({ tag_name: "v1.12.38-1" })).toBeNull();
        expect(parseRelease(null)).toBeNull();
    });
});

describe("helperVerifier", () => {
    const desktopDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
    const fixtures = path.join(desktopDir, "native", "telement-media", "fixtures", "update");
    // The newest build, which has the verify command
    const helper = ["release", "debug"]
        .map((profile) => path.join(desktopDir, "native", "telement-media", "target", profile, "telement-media"))
        .filter((candidate) => fs.existsSync(candidate))
        .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
    const key = fs.readFileSync(path.join(fixtures, "test.pub"), "utf8").split("\n")[1];
    const file = path.join(fixtures, ZIP);

    it.skipIf(!helper)(
        "accepts the signed file with the helper, and refuses it under another release's name",
        async () => {
            const verify = helperVerifier(helper!, key);
            await expect(verify(file, `${file}.minisig`, ZIP)).resolves.toContain(`file:${ZIP}`);
            await expect(verify(file, `${file}.minisig`, "telement-v1.12.39-1-macos-arm64.zip")).rejects.toThrow(
                "another file",
            );
        },
    );

    it.skipIf(process.platform === "win32")(
        "reads the trusted comment the helper prints, and refuses output it can't read",
        async () => {
            const dir = fs.mkdtempSync(path.join(os.tmpdir(), "telement-verify-test-"));
            const fakeHelper = (name: string, output: string): string => {
                const helperFile = path.join(dir, name);
                fs.writeFileSync(helperFile, `#!/bin/sh\necho '${output}'\n`, { mode: 0o755 });
                return helperFile;
            };
            try {
                const verified = helperVerifier(fakeHelper("json", '{"trustedComment":"file:x"}'), key);
                await expect(verified(file, `${file}.minisig`, ZIP)).resolves.toBe("file:x");
                const unreadable = helperVerifier(fakeHelper("text", "Signature verified"), key);
                await expect(unreadable(file, `${file}.minisig`, ZIP)).rejects.toThrow(SyntaxError);
            } finally {
                fs.rmSync(dir, { recursive: true, force: true });
            }
        },
    );
});

describe("isInstalledByNsis", () => {
    let dir: string;

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "telement-"));
    });

    afterEach(() => {
        fs.rmSync(dir, { recursive: true });
    });

    it("is true next to the uninstaller that the installer puts with the app", () => {
        fs.writeFileSync(path.join(dir, "Uninstall Telement.exe"), "");
        expect(isInstalledByNsis(path.join(dir, "Telement.exe"), "Telement")).toBe(true);
    });

    // An update would install a second copy of the app instead of updating the one unpacked from the zip
    it("is false for the app unpacked from the zip", () => {
        expect(isInstalledByNsis(path.join(dir, "Telement.exe"), "Telement")).toBe(false);
    });
});
