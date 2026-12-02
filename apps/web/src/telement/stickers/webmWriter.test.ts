/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { ebmlSize, type WebmFrame, writeWebm } from "./webmWriter";
import { findElement, findElements, readEbml, readFloat, readText, readUint } from "./__mocks__/readWebm";

const ID = {
    DocType: 0x4282,
    DocTypeVersion: 0x4287,
    Segment: 0x18538067,
    Duration: 0x4489,
    TimestampScale: 0x2ad7b1,
    CodecID: 0x86,
    DefaultDuration: 0x23e383,
    PixelWidth: 0xb0,
    PixelHeight: 0xba,
    AlphaMode: 0x53c0,
    MaxBlockAdditionID: 0x55ee,
    Cluster: 0x1f43b675,
    Timestamp: 0xe7,
    SimpleBlock: 0xa3,
    BlockGroup: 0xa0,
    Block: 0xa1,
    ReferenceBlock: 0xfb,
    BlockAddID: 0xee,
    BlockAdditional: 0xa5,
};

/** Frames of 33 ms whose data is their index, and their alpha its negative, a key frame at the start. */
function frames(count: number, alpha: boolean, keyFrames = [0]): WebmFrame[] {
    return Array.from({ length: count }, (_, index) => ({
        data: new Uint8Array([index]),
        alpha: alpha ? new Uint8Array([255 - index]) : undefined,
        keyFrame: keyFrames.includes(index),
        timestamp: index * 33_333,
    }));
}

/** A block's track, its offset from its cluster's timestamp, its flags and its frame. */
function readBlock(data: Uint8Array): { track: number; offset: number; flags: number; frame: number[] } {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    return { track: data[0] & 0x7f, offset: view.getInt16(1), flags: data[3], frame: [...data.subarray(4)] };
}

describe("ebmlSize", () => {
    it.each([
        [0, [0x80]],
        [126, [0xfe]],
        // 127 in one byte would be all ones, which means an unknown size
        [127, [0x40, 0x7f]],
        [16_382, [0x7f, 0xfe]],
        [16_383, [0x20, 0x3f, 0xff]],
        [70_000, [0x21, 0x11, 0x70]],
    ])("writes %d in as few bytes as it needs", (size, bytes) => {
        expect([...ebmlSize(size)]).toEqual(bytes);
    });

    it("refuses what isn't a size", () => {
        expect(() => ebmlSize(-1)).toThrow(RangeError);
        expect(() => ebmlSize(1.5)).toThrow(RangeError);
    });
});

describe("writeWebm", () => {
    it("writes a WebM file of one VP9 track, with its size, length and frame rate", () => {
        const file = readEbml(
            writeWebm({ codec: "V_VP9", width: 512, height: 300, frameDuration: 33_333, frames: frames(90, true) }),
        );

        expect(file.map((element) => element.id)).toEqual([0x1a45dfa3, ID.Segment]);
        expect(readText(findElement(file, ID.DocType)!)).toBe("webm");
        expect(readUint(findElement(file, ID.DocTypeVersion)!)).toBe(4);
        expect(readUint(findElement(file, ID.TimestampScale)!)).toBe(1_000_000);
        expect(readFloat(findElement(file, ID.Duration)!)).toBeCloseTo(3000, 0);
        expect(readText(findElement(file, ID.CodecID)!)).toBe("V_VP9");
        expect(readUint(findElement(file, ID.DefaultDuration)!)).toBe(33_333_000);
        expect(readUint(findElement(file, ID.PixelWidth)!)).toBe(512);
        expect(readUint(findElement(file, ID.PixelHeight)!)).toBe(300);
    });

    it("keeps each frame's alpha beside it, as Matroska's alpha, naming the frame before as a reference", () => {
        const file = readEbml(
            writeWebm({ codec: "V_VP9", width: 4, height: 4, frameDuration: 33_333, frames: frames(3, true) }),
        );

        expect(readUint(findElement(file, ID.AlphaMode)!)).toBe(1);
        expect(readUint(findElement(file, ID.MaxBlockAdditionID)!)).toBe(1);
        expect(findElements(file, ID.SimpleBlock)).toEqual([]);
        const groups = findElements(file, ID.BlockGroup);
        expect(groups.map((group) => readBlock(findElement(group.children!, ID.Block)!.data))).toEqual([
            { track: 1, offset: 0, flags: 0, frame: [0] },
            { track: 1, offset: 33, flags: 0, frame: [1] },
            { track: 1, offset: 67, flags: 0, frame: [2] },
        ]);
        expect(groups.map((group) => findElement(group.children!, ID.BlockAdditional)!.data[0])).toEqual([
            255, 254, 253,
        ]);
        expect(groups.map((group) => readUint(findElement(group.children!, ID.BlockAddID)!))).toEqual([1, 1, 1]);
        // A key frame has no reference; the others name the one before, as a negative offset
        expect(
            groups.map((group) => {
                const reference = findElement(group.children!, ID.ReferenceBlock);
                return reference && new DataView(reference.data.buffer, reference.data.byteOffset).getInt16(0);
            }),
        ).toEqual([undefined, -33, -34]);
    });

    it("writes a video without alpha as simple blocks, flagging its key frames", () => {
        const file = readEbml(
            writeWebm({ codec: "V_VP9", width: 4, height: 4, frameDuration: 33_333, frames: frames(2, false) }),
        );

        expect(findElement(file, ID.AlphaMode)).toBeUndefined();
        expect(findElements(file, ID.SimpleBlock).map((block) => readBlock(block.data).flags)).toEqual([0x80, 0]);
    });

    it("starts a cluster at each key frame, and before a block's offset outgrows 16 bits", () => {
        const times = [0, 40_000_000, 60_000_000];
        const long = frames(3, false, [0, 2]).map((frame, index) => ({ ...frame, timestamp: times[index] }));
        const file = readEbml(writeWebm({ codec: "V_VP9", width: 4, height: 4, frameDuration: 1000, frames: long }));

        const clusters = findElements(file, ID.Cluster);
        expect(clusters.map((cluster) => readUint(findElement(cluster.children!, ID.Timestamp)!))).toEqual([
            0, 40_000, 60_000,
        ]);
        expect(clusters.map((cluster) => findElements(cluster.children!, ID.SimpleBlock).length)).toEqual([1, 1, 1]);

        const keyed = readEbml(
            writeWebm({ codec: "V_VP9", width: 4, height: 4, frameDuration: 33_333, frames: frames(4, true, [0, 2]) }),
        );
        expect(
            findElements(keyed, ID.Cluster).map((cluster) => findElements(cluster.children!, ID.Block).length),
        ).toEqual([2, 2]);
    });

    it("refuses a video that doesn't start with a key frame, or with alpha on some frames only", () => {
        const video = { codec: "V_VP9", width: 4, height: 4, frameDuration: 33_333 };

        expect(() => writeWebm({ ...video, frames: [] })).toThrow(RangeError);
        expect(() => writeWebm({ ...video, frames: frames(2, false, [1]) })).toThrow(RangeError);
        const mixed = frames(2, true);
        mixed[1].alpha = undefined;
        expect(() => writeWebm({ ...video, frames: mixed })).toThrow(RangeError);
    });
});
