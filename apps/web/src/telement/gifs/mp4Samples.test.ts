/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { readMp4Video } from "./mp4Samples";

// A second of a 64 × 48 test pattern at 10 frames a second, H.264 High with B-frames, as ffmpeg writes it
const fixture = new Uint8Array(
    readFileSync(new URL("../../../test/unit-tests/gifs/telegram-gif.mp4", import.meta.url)),
);

describe("readMp4Video", () => {
    it("reads the codec's setup and every sample of an H.264 track", () => {
        const video = readMp4Video(fixture);

        expect(video.codec).toMatch(/^avc1\.64[0-9a-f]{4}$/);
        expect([video.width, video.height]).toEqual([64, 48]);
        expect(video.description[0]).toBe(1);
        expect(video.samples).toHaveLength(10);
        expect(video.samples[0].key).toBe(true);
        for (const sample of video.samples) {
            expect(sample.offset + sample.size).toBeLessThanOrEqual(fixture.length);
            expect(sample.duration).toBe(100_000);
        }
    });

    it("gives each sample the time it shows at, with the B-frames' offsets", () => {
        const times = readMp4Video(fixture).samples.map((sample) => sample.timestamp);
        const shown = [...times].sort((a, b) => a - b);

        expect(times).not.toEqual(shown);
        expect(shown.slice(1).map((time, i) => time - shown[i])).toEqual(Array(9).fill(100_000));
    });

    it("refuses what isn't an MP4 it can read", () => {
        expect(() => readMp4Video(new Uint8Array(64))).toThrow(/Not a readable MP4/);
        expect(() => readMp4Video(fixture.subarray(0, 600))).toThrow(/Not a readable MP4/);
    });
});
