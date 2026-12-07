/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import type { GifFrame } from "../../BasePlatform";
import { FRAME_PART_BYTES, frameRecordParts } from "./gifFrameRecords";

async function* frames(list: GifFrame[]): AsyncGenerator<GifFrame> {
    yield* list;
}

async function collect(parts: AsyncIterable<Uint8Array>): Promise<Uint8Array[]> {
    const all: Uint8Array[] = [];
    for await (const part of parts) all.push(part);
    return all;
}

describe("frameRecordParts", () => {
    it("writes each frame's duration as a little-endian f64 before its pixels", async () => {
        const [part] = await collect(
            frameRecordParts(1, 1, frames([{ rgba: new Uint8Array([1, 2, 3, 4]), duration: 0.25 }])),
        );

        expect(part.byteLength).toBe(12);
        expect(new DataView(part.buffer).getFloat64(0, true)).toBe(0.25);
        expect([...part.subarray(8)]).toEqual([1, 2, 3, 4]);
    });

    it("splits the records into parts of whole records", async () => {
        const side = 1024;
        const frameBytes = side * side * 4;
        const perPart = Math.floor(FRAME_PART_BYTES / (8 + frameBytes));
        const list = Array.from({ length: perPart + 1 }, () => ({ rgba: new Uint8Array(frameBytes), duration: 0.1 }));

        const parts = await collect(frameRecordParts(side, side, frames(list)));

        expect(parts.map((part) => part.byteLength)).toEqual([perPart * (8 + frameBytes), 8 + frameBytes]);
    });

    it("refuses a frame of another size or without a duration", async () => {
        await expect(
            collect(frameRecordParts(2, 1, frames([{ rgba: new Uint8Array(4), duration: 1 }]))),
        ).rejects.toThrow();
        await expect(
            collect(frameRecordParts(1, 1, frames([{ rgba: new Uint8Array(4), duration: 0 }]))),
        ).rejects.toThrow();
    });
});
