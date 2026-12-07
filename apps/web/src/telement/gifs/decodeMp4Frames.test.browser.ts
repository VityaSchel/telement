/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { decodeMp4Frames, gifSize, GIF_MAX_SIDE } from "./decodeMp4Frames";
import { readMp4Video } from "./mp4Samples";

/** A second of a 64 × 48 test pattern at 10 frames a second, H.264 High with B-frames, as ffmpeg writes it. */
async function fixture(): Promise<Blob> {
    const response = await fetch(new URL("../../../test/unit-tests/gifs/telegram-gif.mp4", import.meta.url));
    return new Blob([await response.arrayBuffer()], { type: "video/mp4" });
}

/** Whether this browser decodes the fixture's H.264: Chromium builds without it can't, Electron's can. */
async function canDecode(): Promise<boolean> {
    if (typeof VideoDecoder === "undefined") return false;
    const { codec, description } = readMp4Video(new Uint8Array(await (await fixture()).arrayBuffer()));
    return (await VideoDecoder.isConfigSupported({ codec, description })).supported === true;
}

describe("decodeMp4Frames", () => {
    it("scales within the GIF size, keeping the shape", () => {
        expect(gifSize(64, 48)).toEqual({ width: 64, height: 48 });
        expect(gifSize(1280, 720)).toEqual({ width: GIF_MAX_SIDE, height: 270 });
        expect(gifSize(100, 2000)).toEqual({ width: 24, height: GIF_MAX_SIDE });
    });

    it("decodes every frame in the order they show, each until the next", async ({ skip }) => {
        if (!(await canDecode())) skip();
        const decoded = await decodeMp4Frames(await fixture());
        const frames = [];
        for await (const frame of decoded.frames) frames.push(frame);

        expect([decoded.width, decoded.height]).toEqual([64, 48]);
        expect(frames).toHaveLength(10);
        for (const frame of frames) {
            expect(frame.rgba.byteLength).toBe(64 * 48 * 4);
            expect(frame.duration).toBeCloseTo(0.1, 3);
        }
        // The test pattern moves, so frames differ, and they are opaque
        expect(frames[0].rgba).not.toEqual(frames[9].rgba);
        expect(frames[0].rgba[3]).toBe(255);
    });

    it("stops cleanly when the frames aren't all taken", async ({ skip }) => {
        if (!(await canDecode())) skip();
        const decoded = await decodeMp4Frames(await fixture());
        for await (const frame of decoded.frames) {
            expect(frame.duration).toBeGreaterThan(0);
            break;
        }
    });
});
