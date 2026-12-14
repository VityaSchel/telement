/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, describe, expect, it, vi } from "vitest";

import { decodeMp4Frames, GIF_MAX_SIDE } from "./decodeMp4Frames";
import { type Mp4Video, readMp4Video } from "./mp4Samples";

/** Changes the video the MP4 reader gives, for a test that needs another video than the fixture. */
const reader = vi.hoisted(() => ({ change: undefined as ((video: Mp4Video) => Mp4Video) | undefined }));

vi.mock(import("./mp4Samples"), async (importOriginal) => {
    const original = await importOriginal();
    return {
        ...original,
        readMp4Video: (data: Uint8Array): Mp4Video => {
            const video = original.readMp4Video(data);
            return reader.change?.(video) ?? video;
        },
    };
});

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
    afterEach(() => {
        reader.change = undefined;
    });

    it("scales within the GIF size, keeping the shape", async ({ skip }) => {
        if (!(await canDecode())) skip();
        reader.change = (video) => ({ ...video, width: 1280, height: 720 });
        const decoded = await decodeMp4Frames(await fixture());

        expect([decoded.width, decoded.height]).toEqual([GIF_MAX_SIDE, 270]);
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

    it("drops frames above 30 a second, each kept frame showing until the next kept one", async ({ skip }) => {
        if (!(await canDecode())) skip();
        // The fixture's ten frames, a tenth of a second apart, at 60 a second instead
        reader.change = (video) => ({
            ...video,
            samples: video.samples.map((sample) => ({
                ...sample,
                timestamp: Math.round(sample.timestamp / 6),
                duration: Math.round(sample.duration / 6),
            })),
        });
        const decoded = await decodeMp4Frames(await fixture());
        const frames = [];
        for await (const frame of decoded.frames) frames.push(frame);

        expect(frames).toHaveLength(5);
        for (const frame of frames) expect(frame.duration).toBeCloseTo(1 / 30, 3);
    });

    it("refuses a video too long for a GIF", async ({ skip }) => {
        if (!(await canDecode())) skip();
        // At 64 × 48, the pixel cap allows 54,613 frames
        reader.change = (video) => ({ ...video, samples: Array(60_000).fill(video.samples[0]) });

        await expect(decodeMp4Frames(await fixture())).rejects.toThrow("Too long for a GIF");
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
