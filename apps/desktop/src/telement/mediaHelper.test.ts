/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import {
    compressMedia,
    findMediaHelper,
    helperBinFolder,
    helperCandidates,
    helperFileName,
    isMediaKind,
    MAX_INPUT_BYTES,
} from "./mediaHelper.js";

const describeOnPosix = process.platform === "win32" ? describe.skip : describe;

/** A stand-in for the helper, which acts as the script says on its arguments: `$1` kind, `$2` input, `$3` output. */
function fakeHelper(directory: string, name: string, script: string): string {
    const file = path.join(directory, name);
    writeFileSync(file, `#!/bin/sh\n${script}\n`, { mode: 0o755 });
    return file;
}

function tempEntries(): string[] {
    return readdirSync(os.tmpdir()).filter((entry) => entry.startsWith("telement-media-"));
}

describe("media helper", () => {
    it("names the helper and its build folder as electron-builder does", () => {
        expect(helperFileName("win32")).toBe("telement-media.exe");
        expect(helperFileName("darwin")).toBe("telement-media");
        expect(helperBinFolder("darwin", "arm64")).toBe("mac-arm64");
        expect(helperBinFolder("win32", "x64")).toBe("win-x64");
        expect(helperBinFolder("linux", "x64")).toBe("linux-x64");
    });

    it("looks in the resources of a packaged app, and in the checkout otherwise", () => {
        const name = helperFileName();
        expect(helperCandidates("/app/resources", true)).toEqual([path.join("/app/resources", name)]);
        const fromSources = helperCandidates(undefined, false);
        expect(fromSources[0]).toMatch(new RegExp(`native[/\\\\]bin[/\\\\]${helperBinFolder()}[/\\\\]${name}$`));
        expect(fromSources[1]).toMatch(/native[/\\]telement-media[/\\]target[/\\]release[/\\]telement-media/);
        expect(findMediaHelper("/nowhere", true)).toBeNull();
    });

    it("compresses only GIFs and still images", () => {
        expect(isMediaKind("gif")).toBe(true);
        expect(isMediaKind("image")).toBe(true);
        expect(isMediaKind("frames")).toBe(false);
        expect(isMediaKind(undefined)).toBe(false);
    });

    it("sends files as they are without a helper, empty or too large", async () => {
        expect(await compressMedia(null, "image", new Uint8Array([1]))).toBeNull();
        expect(await compressMedia("/nowhere", "image", new Uint8Array())).toBeNull();
        const tooLarge = { byteLength: MAX_INPUT_BYTES + 1 } as Uint8Array;
        expect(await compressMedia("/nowhere", "image", tooLarge)).toBeNull();
    });

    describeOnPosix("running it", () => {
        let directory: string;
        beforeAll(() => {
            directory = mkdtempSync(path.join(os.tmpdir(), "media-helper-test-"));
        });
        afterAll(() => rmSync(directory, { recursive: true, force: true }));

        it("returns what the helper wrote, with what it says of it, and cleans up", async () => {
            const helper = fakeHelper(
                directory,
                "ok",
                `[ "$1" = image ] && [ "$(cat "$2")" = big ] || exit 9
printf small > "$3"
echo '{"width":30,"height":20,"size":5,"mimetype":"image/jpeg"}'`,
            );
            const before = tempEntries();

            const result = await compressMedia(helper, "image", new TextEncoder().encode("big"));

            expect(result).toEqual({
                data: new TextEncoder().encode("small"),
                mimetype: "image/jpeg",
                width: 30,
                height: 20,
            });
            expect(tempEntries()).toEqual(before);
        });

        it("sends the file as it is when the helper leaves it, fails or says something unexpected", async () => {
            const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
            const input = new Uint8Array([1, 2, 3]);

            expect(await compressMedia(fakeHelper(directory, "unsupported", "exit 3"), "gif", input)).toBeNull();
            expect(warn).not.toHaveBeenCalled();

            expect(
                await compressMedia(fakeHelper(directory, "fails", "echo broken >&2; exit 1"), "gif", input),
            ).toBeNull();
            expect(warn).toHaveBeenCalledWith(expect.stringContaining("broken"));

            const garbage = fakeHelper(directory, "garbage", 'printf x > "$3"; echo nope');
            expect(await compressMedia(garbage, "gif", input)).toBeNull();
            warn.mockRestore();
        });
    });

    const devHelper = helperCandidates(undefined, false).find((candidate) => existsSync(candidate));
    describe.skipIf(!devHelper)("the helper built from the checkout", () => {
        it("re-encodes a GIF", async () => {
            const gif = readFileSync(path.join(import.meta.dirname, "..", "__fixtures__", "two-colors.gif"));
            const result = await compressMedia(devHelper!, "gif", new Uint8Array(gif));
            expect(result).toMatchObject({ mimetype: "image/gif", width: 2, height: 2 });
            expect(Buffer.from(result!.data.subarray(0, 6)).toString()).toBe("GIF89a");
        });
    });
});
