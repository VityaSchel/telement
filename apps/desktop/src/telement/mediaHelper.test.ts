/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import {
    compressMedia,
    findMediaHelper,
    FrameSessions,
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

function tempEntries(prefix = "telement-media-"): string[] {
    return readdirSync(os.tmpdir()).filter((entry) => entry.startsWith(prefix));
}

/** Frame records as the web app sends them: each frame's duration as a little-endian f64, then its RGBA pixels. */
function records(frames: { rgba: number[]; duration: number }[]): Uint8Array {
    const length = 8 + frames[0].rgba.length;
    const bytes = new Uint8Array(frames.length * length);
    frames.forEach(({ rgba, duration }, i) => {
        new DataView(bytes.buffer).setFloat64(i * length, duration, true);
        bytes.set(rgba, i * length + 8);
    });
    return bytes;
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

        it("writes frames sent in parts to one raw frames file for the helper, and cleans up", async () => {
            const helper = fakeHelper(
                directory,
                "frames",
                `[ "$1" = frames ] && [ "$(head -c 4 "$2")" = TMF1 ] && [ "$(wc -c < "$2" | tr -d ' ')" = 44 ] || exit 9
printf GIF89a > "$3"
echo '{"width":1,"height":2,"size":6,"mimetype":"image/gif"}'`,
            );
            const sessions = new FrameSessions(() => helper);
            const before = tempEntries("telement-frames-");

            const id = await sessions.begin(1, 2);
            expect(await sessions.append(id, records([{ rgba: [1, 2, 3, 4, 5, 6, 7, 8], duration: 0.1 }]))).toBe(true);
            expect(await sessions.append(id, records([{ rgba: [8, 7, 6, 5, 4, 3, 2, 1], duration: 0.2 }]))).toBe(true);
            const result = await sessions.finish(id);

            expect(result).toEqual({
                data: new TextEncoder().encode("GIF89a"),
                mimetype: "image/gif",
                width: 1,
                height: 2,
            });
            expect(sessions.size).toBe(0);
            expect(tempEntries("telement-frames-")).toEqual(before);
        });

        it("drops a session sent records that aren't whole, too many bytes, or ended without a GIF", async () => {
            const helper = fakeHelper(directory, "never", "exit 9");
            const sessions = new FrameSessions(() => helper, 32);
            const before = tempEntries("telement-frames-");

            const broken = await sessions.begin(1, 1);
            expect(await sessions.append(broken, new Uint8Array(13))).toBe(false);
            expect(await sessions.finish(broken)).toBeNull();

            const large = await sessions.begin(1, 1);
            expect(
                await sessions.append(
                    large,
                    records(Array.from({ length: 2 }, () => ({ rgba: [0, 0, 0, 0], duration: 1 }))),
                ),
            ).toBe(true);
            expect(await sessions.append(large, records([{ rgba: [0, 0, 0, 0], duration: 1 }]))).toBe(false);

            const cancelled = await sessions.begin(1, 1);
            await sessions.cancel(cancelled);
            expect(await sessions.append("frames-nope", new Uint8Array(12))).toBe(false);
            expect(sessions.size).toBe(0);
            expect(tempEntries("telement-frames-")).toEqual(before);
        });
    });

    it("starts no frames without a helper, and only for a sensible size", async () => {
        expect(await new FrameSessions(() => null).begin(1, 1)).toBeNull();
        await expect(new FrameSessions(() => "/helper").begin(0, 1)).rejects.toThrow();
        await expect(new FrameSessions(() => "/helper").begin(1, 5000)).rejects.toThrow();
    });

    it("leaves no folder or open file behind when it can't start the frames file", async () => {
        const sessions = new FrameSessions(() => "/helper");
        const before = tempEntries("telement-frames-");
        const handle = { write: vi.fn().mockRejectedValue(new Error("ENOSPC")), close: vi.fn(async () => {}) };
        const open = vi
            .spyOn(fs, "open")
            .mockRejectedValueOnce(new Error("EMFILE"))
            .mockResolvedValueOnce(handle as unknown as fs.FileHandle);
        try {
            await expect(sessions.begin(1, 1)).rejects.toThrow("EMFILE");
            await expect(sessions.begin(1, 1)).rejects.toThrow("ENOSPC");
        } finally {
            open.mockRestore();
        }

        expect(handle.close).toHaveBeenCalledOnce();
        expect(sessions.size).toBe(0);
        expect(tempEntries("telement-frames-")).toEqual(before);
    });

    it("drops a session the web app stops feeding, two minutes after the last frames came", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        try {
            const sessions = new FrameSessions(() => "/helper");
            const before = tempEntries("telement-frames-");
            const id = await sessions.begin(1, 1);

            vi.advanceTimersByTime(100_000);
            expect(await sessions.append(id, records([{ rgba: [0, 0, 0, 0], duration: 1 }]))).toBe(true);
            vi.advanceTimersByTime(100_000);
            expect(sessions.size).toBe(1);

            vi.advanceTimersByTime(20_000);
            await vi.waitFor(() => {
                expect(sessions.size).toBe(0);
                expect(tempEntries("telement-frames-")).toEqual(before);
            });
        } finally {
            vi.useRealTimers();
        }
    });

    const devHelper = helperCandidates(undefined, false).find((candidate) => existsSync(candidate));
    describe.skipIf(!devHelper)("the helper built from the checkout", () => {
        it("re-encodes a GIF", async () => {
            const gif = readFileSync(path.join(import.meta.dirname, "..", "__fixtures__", "two-colors.gif"));
            const result = await compressMedia(devHelper!, "gif", new Uint8Array(gif));
            expect(result).toMatchObject({ mimetype: "image/gif", width: 2, height: 2 });
            expect(Buffer.from(result!.data.subarray(0, 6)).toString()).toBe("GIF89a");
        });

        it("makes a GIF of raw frames", async () => {
            const sessions = new FrameSessions(() => devHelper!);
            const red = [255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255];
            const blue = [0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255];
            const id = await sessions.begin(2, 2);
            await sessions.append(
                id,
                records([
                    { rgba: red, duration: 0.5 },
                    { rgba: blue, duration: 0.25 },
                ]),
            );

            const result = await sessions.finish(id);

            expect(result).toMatchObject({ mimetype: "image/gif", width: 2, height: 2 });
            expect(Buffer.from(result!.data.subarray(0, 6)).toString()).toBe("GIF89a");
        });
    });
});
