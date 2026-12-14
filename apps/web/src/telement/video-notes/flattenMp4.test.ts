/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

import { flattenMp4 } from "./flattenMp4";

interface Box {
    type: string;
    start: number;
    bodyStart: number;
    end: number;
}

/** A sample as the flat file lists it. */
interface FlatSample {
    offset: number;
    size: number;
    duration: number;
    compositionOffset: number;
}

interface FlatTrack {
    id: number;
    timescale: number;
    tkhdDuration: number;
    mdhdDuration: number;
    samples: FlatSample[];
    syncSamples?: number[];
    cttsVersion?: number;
    edits?: [number, number][];
    /** The sample entries, byte for byte. */
    stsd: Uint8Array;
}

interface FlatFile {
    top: string[];
    moov: string[];
    timescale: number;
    duration: number;
    tracks: FlatTrack[];
}

/** A sample of a fragmented file: where it lies, and when it decodes. */
interface FragmentSample {
    source: number;
    size: number;
    decodeTime: number;
    sync: boolean;
}

const view = (data: Uint8Array): DataView => new DataView(data.buffer, data.byteOffset, data.byteLength);

function readBoxes(data: Uint8Array, start = 0, end = data.length): Box[] {
    const boxes: Box[] = [];
    for (let position = start; position < end;) {
        const size = view(data).getUint32(position);
        const type = String.fromCharCode(...data.subarray(position + 4, position + 8));
        boxes.push({ type, start: position, bodyStart: position + 8, end: position + size });
        position += size;
    }
    return boxes;
}

const children = (data: Uint8Array, parent: Box): Box[] => readBoxes(data, parent.bodyStart, parent.end);
const child = (data: Uint8Array, parent: Box, type: string): Box | undefined =>
    children(data, parent).find((box) => box.type === type);

function path(data: Uint8Array, parent: Box, ...types: string[]): Box {
    return types.reduce((box, type) => child(data, box, type)!, parent);
}

/** The body's 32-bit numbers after a full box's version and flags. */
function words(data: Uint8Array, box: Box, signed = false): number[] {
    const numbers: number[] = [];
    for (let position = box.bodyStart + 4; position + 4 <= box.end; position += 4) {
        numbers.push(signed ? view(data).getInt32(position) : view(data).getUint32(position));
    }
    return numbers;
}

/** `[count, value]` pairs after their number, as `stts` and `ctts` list them, one value per sample. */
function expandRuns(table: number[]): number[] {
    const values: number[] = [];
    for (let entry = 0; entry < table[0]; entry++) {
        values.push(...Array<number>(table[1 + entry * 2]).fill(table[2 + entry * 2]));
    }
    return values;
}

/** The duration in a version 0 or 1 `mvhd`, `tkhd` or `mdhd` box. */
function headerDuration(data: Uint8Array, box: Box): number {
    const version = data[box.bodyStart];
    const offset = box.bodyStart + (box.type === "tkhd" ? [20, 28] : [16, 24])[version];
    return version === 1 ? Number(view(data).getBigUint64(offset)) : view(data).getUint32(offset);
}

function headerTimescale(data: Uint8Array, box: Box): number {
    return view(data).getUint32(box.bodyStart + (data[box.bodyStart] === 1 ? 20 : 12));
}

function readFlatTrack(data: Uint8Array, trak: Box): FlatTrack {
    const tkhd = path(data, trak, "tkhd");
    const mdhd = path(data, trak, "mdia", "mdhd");
    const stbl = path(data, trak, "mdia", "minf", "stbl");
    const table = (type: string, signed = false): number[] | undefined => {
        const box = child(data, stbl, type);
        return box && words(data, box, signed);
    };
    const durations = expandRuns(table("stts")!);
    const [, count, ...sizes] = table("stsz")!;
    const [, ...chunkOffsets] = table("stco")!;
    const stsc = table("stsc")!;
    const offsets: number[] = [];
    chunkOffsets.forEach((chunkOffset, chunk) => {
        const row = Math.max(...[...Array(stsc[0]).keys()].filter((index) => stsc[1 + index * 3] <= chunk + 1));
        let offset = chunkOffset;
        for (let sample = 0; sample < stsc[2 + row * 3]; sample++) {
            const size = sizes[offsets.length];
            offsets.push(offset);
            offset += size;
        }
    });
    expect(sizes).toHaveLength(count);
    expect(offsets).toHaveLength(count);
    expect(durations).toHaveLength(count);
    const ctts = child(data, stbl, "ctts");
    const compositionOffsets = ctts ? expandRuns(words(data, ctts, data[ctts.bodyStart] === 1)) : [];
    const elst = child(data, trak, "edts") && path(data, trak, "edts", "elst");
    const edits = elst && words(data, elst, true);
    return {
        id: view(data).getUint32(tkhd.bodyStart + (data[tkhd.bodyStart] === 1 ? 20 : 12)),
        timescale: headerTimescale(data, mdhd),
        tkhdDuration: headerDuration(data, tkhd),
        mdhdDuration: headerDuration(data, mdhd),
        samples: sizes.map((size, index) => ({
            offset: offsets[index],
            size,
            duration: durations[index],
            compositionOffset: compositionOffsets[index] ?? 0,
        })),
        syncSamples: table("stss")?.slice(1),
        cttsVersion: ctts && data[ctts.bodyStart],
        edits: edits && [...Array(edits[0]).keys()].map((index) => [edits[1 + index * 3], edits[2 + index * 3]]),
        stsd: data.subarray(path(data, stbl, "stsd").start, path(data, stbl, "stsd").end),
    };
}

function readFlat(data: Uint8Array): FlatFile {
    const top = readBoxes(data);
    const moov = top.find((box) => box.type === "moov")!;
    const mvhd = path(data, moov, "mvhd");
    return {
        top: top.map((box) => box.type),
        moov: children(data, moov).map((box) => box.type),
        timescale: headerTimescale(data, mvhd),
        duration: headerDuration(data, mvhd),
        tracks: children(data, moov)
            .filter((box) => box.type === "trak")
            .map((trak) => readFlatTrack(data, trak)),
    };
}

/** The type of a track's first sample entry, such as `avc1`. */
const entryType = (track: FlatTrack): string => String.fromCharCode(...track.stsd.subarray(20, 24));

/** When each sample of a flat track decodes, in its timescale. */
function decodeTimes(track: FlatTrack): number[] {
    let time = 0;
    return track.samples.map((sample) => (time += sample.duration) - sample.duration);
}

/**
 * The samples of a fragmented file as Chromium writes it, by track: its track fragments take their base from the moof,
 * every track run has a data offset and lists each sample's duration and size, and a sample's flags come from the
 * first sample's flags of its run or the track fragment's defaults.
 */
function readChromiumFragments(data: Uint8Array): Map<number, FragmentSample[]> {
    const tracks = new Map<number, FragmentSample[]>();
    for (const moof of readBoxes(data).filter((box) => box.type === "moof")) {
        for (const traf of children(data, moof).filter((box) => box.type === "traf")) {
            const tfhd = path(data, traf, "tfhd");
            const [tfhdFlags, id, defaultFlags] = [
                view(data).getUint32(tfhd.bodyStart) & 0xffffff,
                ...words(data, tfhd),
            ];
            expect(tfhdFlags).toBe(0x20020);
            const tfdt = path(data, traf, "tfdt");
            expect(data[tfdt.bodyStart]).toBe(1);
            let decodeTime = Number(view(data).getBigUint64(tfdt.bodyStart + 4));
            const samples = tracks.get(id) ?? [];
            tracks.set(id, samples);
            for (const trun of children(data, traf).filter((box) => box.type === "trun")) {
                const runFlags = view(data).getUint32(trun.bodyStart) & 0xffffff;
                expect(runFlags & ~0x4).toBe(0x301);
                const [count, dataOffset, ...rest] = words(data, trun, true);
                const firstFlags = runFlags & 0x4 ? rest.shift() : undefined;
                let source = moof.start + dataOffset;
                for (let index = 0; index < count; index++) {
                    const [duration, size] = rest.slice(index * 2, index * 2 + 2);
                    const flags = index === 0 && firstFlags !== undefined ? firstFlags : defaultFlags;
                    samples.push({ source, size, decodeTime, sync: !(flags & 0x10000) });
                    source += size;
                    decodeTime += duration;
                }
            }
        }
    }
    return tracks;
}

function fixture(name: string): Uint8Array<ArrayBuffer> {
    const file = fileURLToPath(import.meta.resolve(`../../../test/unit-tests/video-notes/${name}`));
    return new Uint8Array(fs.readFileSync(file));
}

/** Where the bytes of the two files' samples differ: none when each flat sample holds its fragment sample's bytes. */
function differingSamples(input: Uint8Array, output: Uint8Array, from: FragmentSample[], to: FlatSample[]): number[] {
    return to.flatMap((sample, index) => {
        const original = input.subarray(from[index].source, from[index].source + from[index].size);
        const copy = output.subarray(sample.offset, sample.offset + sample.size);
        return copy.length === original.length && copy.every((byte, at) => byte === original[at]) ? [] : [index];
    });
}

/** One sample of a made-up track: its size, how long it lasts, and whether it decodes on its own. */
interface MadeSample {
    size: number;
    duration: number;
    sync?: boolean;
    compositionOffset?: number;
}

/** A made-up track: its samples by fragment, and when each fragment's samples start decoding. */
interface MadeTrack {
    id: number;
    timescale: number;
    fragments: { decodeTime?: number; samples: MadeSample[] }[];
    /** The media time of an edit list the track starts with. */
    mediaStart?: number;
}

const u32 = (...values: number[]): Uint8Array => {
    const bytes = new Uint8Array(values.length * 4);
    values.forEach((value, index) => view(bytes).setUint32(index * 4, value >>> 0));
    return bytes;
};
const u64 = (value: number): Uint8Array => u32(Math.floor(value / 2 ** 32), value % 2 ** 32);
const ascii = (text: string): Uint8Array => new TextEncoder().encode(text);

function makeBox(type: string, ...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
    const size = parts.reduce((sum, part) => sum + part.length, 8);
    const bytes = new Uint8Array(size);
    bytes.set(u32(size));
    bytes.set(ascii(type), 4);
    let offset = 8;
    for (const part of parts) {
        bytes.set(part, offset);
        offset += part.length;
    }
    return bytes;
}

const makeFullBox = (type: string, version: number, flags: number, ...parts: Uint8Array[]): Uint8Array =>
    makeBox(type, u32(version * 2 ** 24 + flags), ...parts);

/** A made-up sample's bytes: its track's ID, then its number, over and over. */
const sampleBytes = (track: number, sample: number, size: number): Uint8Array =>
    Uint8Array.from({ length: size }, (_, index) => (index % 2 === 0 ? track : sample % 256));

function makeTrak(track: MadeTrack, samplesInMoov: boolean): Uint8Array {
    const edits = track.mediaStart === undefined ? [] : [u32(1, 1000, track.mediaStart, 0x10000)];
    return makeBox(
        "trak",
        makeFullBox("tkhd", 0, 3, u32(0, 0, track.id, 0, 1), new Uint8Array(60)),
        ...edits.map((list) => makeBox("edts", makeFullBox("elst", 0, 0, list))),
        makeBox(
            "mdia",
            makeFullBox("mdhd", 0, 0, u32(0, 0, track.timescale, 1), new Uint8Array(4)),
            makeBox(
                "minf",
                makeBox(
                    "stbl",
                    makeFullBox("stsd", 0, 0, u32(1), makeBox("test", new Uint8Array([1, 2, 3]))),
                    makeFullBox("stts", 0, 0, u32(0)),
                    makeFullBox("stsc", 0, 0, u32(0)),
                    makeFullBox("stsz", 0, 0, samplesInMoov ? u32(0, 1, 10) : u32(0, 0)),
                    makeFullBox("stco", 0, 0, u32(0)),
                ),
            ),
        ),
    );
}

/**
 * A made-up fragmented MP4. Its fragments' data offsets are as Chromium writes them, from the start of the moof; or,
 * `chained`, the first track fragment of each moof says where in the file its data starts, each track fragment has two
 * runs, and no run has a data offset: its data follows the run before it.
 */
function makeMp4(tracks: MadeTrack[], { chained = false, samplesInMoov = false } = {}): Uint8Array<ArrayBuffer> {
    const ftyp = makeBox("ftyp", ascii("isom"), u32(0x200), ascii("isomiso6mp41"));
    const moov = makeBox(
        "moov",
        makeFullBox("mvhd", 0, 0, u32(0, 0, 1000, 0), new Uint8Array(80)),
        ...tracks.map((track) => makeTrak(track, samplesInMoov)),
        makeBox("mvex", ...tracks.map((track) => makeFullBox("trex", 0, 0, u32(track.id, 1, 0, 0, 0x10000)))),
    );
    const parts = [ftyp, moov];
    let fileLength = ftyp.length + moov.length;
    const fragmentCount = Math.max(...tracks.map((track) => track.fragments.length));
    const sampleNumbers = new Map(tracks.map((track) => [track.id, 0]));
    for (let index = 0; index < fragmentCount; index++) {
        const present = tracks.filter((track) => track.fragments[index]);
        const moofFor = (moofLength: number): Uint8Array<ArrayBuffer> => {
            let dataStart = moofLength + 8;
            return makeBox(
                "moof",
                makeFullBox("mfhd", 0, 0, u32(index + 1)),
                ...present.map((track, position) => {
                    const fragment = track.fragments[index];
                    const base = chained && position === 0 ? u64(fileLength + dataStart) : new Uint8Array();
                    const tfhdFlags = chained ? (position === 0 ? 0x1 : 0) : 0x20000;
                    const offsets = fragment.samples.some((sample) => sample.compositionOffset !== undefined);
                    const runs = chained
                        ? [fragment.samples.slice(0, 1), fragment.samples.slice(1)]
                        : [fragment.samples];
                    const truns = runs.map((samples) => {
                        const flags = (chained ? 0 : 0x1) | 0x700 | (offsets ? 0x800 : 0);
                        const trun = makeFullBox(
                            "trun",
                            1,
                            flags,
                            u32(samples.length),
                            chained ? new Uint8Array() : u32(dataStart),
                            ...samples.map((sample) =>
                                u32(
                                    sample.duration,
                                    sample.size,
                                    sample.sync ? 0x2000000 : 0x1010000,
                                    ...(offsets ? [sample.compositionOffset ?? 0] : []),
                                ),
                            ),
                        );
                        dataStart += samples.reduce((sum, sample) => sum + sample.size, 0);
                        return trun;
                    });
                    const tfdt =
                        fragment.decodeTime === undefined ? [] : [makeFullBox("tfdt", 1, 0, u64(fragment.decodeTime))];
                    return makeBox("traf", makeFullBox("tfhd", 0, tfhdFlags, u32(track.id), base), ...tfdt, ...truns);
                }),
            );
        };
        const moof = moofFor(moofFor(0).length);
        const data = present.flatMap((track) =>
            track.fragments[index].samples.map((sample) => {
                const number = sampleNumbers.get(track.id)!;
                sampleNumbers.set(track.id, number + 1);
                return sampleBytes(track.id, number, sample.size);
            }),
        );
        const mdat = makeBox("mdat", ...data);
        parts.push(moof, mdat);
        fileLength += moof.length + mdat.length;
    }
    return makeBox("file", ...parts).subarray(8);
}

/** `count` samples of this size and length, the first a sync sample. */
const samples = (count: number, size: number, duration: number): MadeSample[] =>
    Array.from({ length: count }, (_, index) => ({ size: size + index, duration, sync: index === 0 }));

describe("flattenMp4", () => {
    describe.each([
        ["H.264 and AAC", "chromium-avc1-aac.mp4", "mp4a"],
        ["H.264 and Opus", "chromium-avc1-opus.mp4", "Opus"],
    ])("with Chromium's %s", (_, name, audioEntry) => {
        let input: Uint8Array<ArrayBuffer>;
        let fragments: Map<number, FragmentSample[]>;
        let data: Uint8Array<ArrayBuffer>;
        let durationMs: number;
        let flat: FlatFile;

        beforeAll(() => {
            input = fixture(name);
            fragments = readChromiumFragments(input);
            ({ data, durationMs } = flattenMp4(input));
            flat = readFlat(data);
        });

        it("writes ftyp, moov and mdat, without fragments", () => {
            expect(readBoxes(input).map((box) => box.type)).toContain("moof");
            expect(flat.top).toEqual(["ftyp", "moov", "mdat"]);
            expect(flat.moov).toEqual(["mvhd", "trak", "trak"]);
            expect(data.subarray(0, readBoxes(input)[0].end)).toEqual(input.subarray(0, readBoxes(input)[0].end));
        });

        it("keeps the sample entries byte for byte", () => {
            const original = readBoxes(input).find((box) => box.type === "moov")!;
            const entries = children(input, original)
                .filter((box) => box.type === "trak")
                .map((trak) => {
                    const stsd = path(input, trak, "mdia", "minf", "stbl", "stsd");
                    return input.subarray(stsd.start, stsd.end);
                });
            expect(flat.tracks.map((track) => track.stsd)).toEqual(entries);
            expect(flat.tracks.map(entryType).sort()).toEqual([audioEntry, "avc1"].sort());
        });

        it("lists every sample of the fragments, each pointing at its bytes", () => {
            for (const track of flat.tracks) {
                const original = fragments.get(track.id)!;
                expect(track.samples.map((sample) => sample.size)).toEqual(original.map((sample) => sample.size));
                expect(differingSamples(input, data, original, track.samples)).toEqual([]);
            }
            const mdat = readBoxes(data)[2];
            const total = flat.tracks.flatMap((track) => track.samples).reduce((sum, sample) => sum + sample.size, 0);
            expect(mdat.end - mdat.bodyStart).toBe(total);
        });

        it("decodes each sample when the fragments did, the last lasting as long as the one before it", () => {
            for (const track of flat.tracks) {
                const original = fragments.get(track.id)!;
                expect(decodeTimes(track)).toEqual(original.map((sample) => sample.decodeTime));
                const [beforeLast, last] = track.samples.slice(-2);
                expect(last.duration).toBe(beforeLast.duration);
            }
        });

        it("writes the samples' length into mvhd, tkhd and mdhd", () => {
            for (const track of flat.tracks) {
                const length = track.samples.reduce((sum, sample) => sum + sample.duration, 0);
                expect(track.mdhdDuration).toBe(length);
                expect(track.tkhdDuration).toBe(Math.round((length / track.timescale) * flat.timescale));
            }
            expect(flat.duration).toBe(Math.max(...flat.tracks.map((track) => track.tkhdDuration)));
            expect(flat.timescale).toBe(1000);
            expect(durationMs).toBe(flat.duration);
            // Recorded for 2 seconds
            expect(durationMs).toBeGreaterThan(1850);
            expect(durationMs).toBeLessThan(2300);
        });

        it("lists the video's key frames, about one a second, and no composition offsets or edits", () => {
            const video = flat.tracks.find((track) => entryType(track) === "avc1")!;
            const audio = flat.tracks.find((track) => entryType(track) === audioEntry)!;
            const keyFrames = fragments.get(video.id)!.flatMap((sample, index) => (sample.sync ? [index + 1] : []));
            expect(video.syncSamples).toEqual(keyFrames);
            expect(keyFrames[0]).toBe(1);
            expect(keyFrames.length).toBeGreaterThanOrEqual(2);
            expect(keyFrames.length).toBeLessThanOrEqual(3);
            expect(audio.syncSamples).toBeUndefined();
            expect(flat.tracks.map((track) => [track.cttsVersion, track.edits])).toEqual([
                [undefined, undefined],
                [undefined, undefined],
            ]);
        });

        it("returns a flat file unchanged, with the length in its mvhd", () => {
            const again = flattenMp4(data);
            expect(again.data).toBe(data);
            expect(again.durationMs).toBe(durationMs);
        });
    });

    it("follows data offsets from explicit bases, earlier runs and earlier track fragments", () => {
        const tracks: MadeTrack[] = [
            {
                id: 1,
                timescale: 30_000,
                fragments: [{ samples: samples(3, 100, 1000) }, { samples: samples(2, 50, 1000) }],
            },
            {
                id: 2,
                timescale: 48_000,
                fragments: [{ samples: samples(4, 10, 1024) }, { samples: samples(4, 20, 1024) }],
            },
        ];
        const input = makeMp4(tracks, { chained: true });
        const { data } = flattenMp4(input);
        const flat = readFlat(data);
        for (const [index, track] of flat.tracks.entries()) {
            const made = tracks[index].fragments.flatMap((fragment) => fragment.samples);
            expect(track.samples.map((sample) => sample.size)).toEqual(made.map((sample) => sample.size));
            track.samples.forEach((sample, number) => {
                expect(data.subarray(sample.offset, sample.offset + sample.size)).toEqual(
                    sampleBytes(track.id, number, sample.size),
                );
            });
        }
        expect(flat.tracks[0].syncSamples).toEqual([1, 4]);
    });

    it("lasts each fragment's last sample until the next fragment's decode time", () => {
        const input = makeMp4([
            {
                id: 1,
                timescale: 1000,
                fragments: [
                    { decodeTime: 0, samples: samples(3, 10, 30) },
                    { decodeTime: 100, samples: samples(2, 10, 40) },
                    { decodeTime: 170, samples: samples(2, 10, 20) },
                    // A fragment that starts before the last sample did can't make it last less than nothing
                    { decodeTime: 150, samples: samples(2, 10, 50) },
                ],
            },
        ]);
        const [track] = readFlat(flattenMp4(input).data).tracks;
        expect(track.samples.map((sample) => sample.duration)).toEqual([30, 30, 40, 40, 30, 20, 20, 50, 50]);
    });

    it("writes signed composition offsets as version 1 of ctts, and unsigned ones as version 0", () => {
        const withOffsets = (offsets: number[]): FlatTrack => {
            const made = offsets.map((compositionOffset, index) => ({
                size: 5,
                duration: 100,
                sync: index === 0,
                compositionOffset,
            }));
            return readFlat(flattenMp4(makeMp4([{ id: 1, timescale: 1000, fragments: [{ samples: made }] }])).data)
                .tracks[0];
        };
        const signed = withOffsets([0, 200, -100, -100]);
        expect(signed.cttsVersion).toBe(1);
        expect(signed.samples.map((sample) => sample.compositionOffset)).toEqual([0, 200, -100, -100]);
        const unsigned = withOffsets([100, 300, 0, 0]);
        expect(unsigned.cttsVersion).toBe(0);
        expect(unsigned.samples.map((sample) => sample.compositionOffset)).toEqual([100, 300, 0, 0]);
        expect(withOffsets([0, 0, 0, 0]).cttsVersion).toBeUndefined();
    });

    it("keeps where an edit list started the media, over all of its samples", () => {
        const input = makeMp4([
            { id: 1, timescale: 48_000, mediaStart: 2112, fragments: [{ samples: samples(100, 10, 1024) }] },
        ]);
        const { data, durationMs } = flattenMp4(input);
        const [track] = readFlat(data).tracks;
        expect(track.mdhdDuration).toBe(102_400);
        expect(track.edits).toEqual([[Math.round(((102_400 - 2112) / 48_000) * 1000), 2112]]);
        expect(track.tkhdDuration).toBe(2089);
        expect(durationMs).toBe(2089);
    });

    it("keeps a track that started later that far behind the other with an empty edit", () => {
        const input = makeMp4([
            { id: 1, timescale: 1000, fragments: [{ decodeTime: 500, samples: samples(10, 10, 100) }] },
            { id: 2, timescale: 48_000, fragments: [{ decodeTime: 48_000 * 0.75, samples: samples(10, 10, 4800) }] },
        ]);
        const { data, durationMs } = flattenMp4(input);
        const flat = readFlat(data);
        expect(flat.tracks.map((track) => track.edits)).toEqual([
            undefined,
            [
                [250, -1],
                [1000, 0],
            ],
        ]);
        expect(flat.tracks.map((track) => track.tkhdDuration)).toEqual([1000, 1250]);
        expect(flat.duration).toBe(1250);
        expect(durationMs).toBe(1250);
    });

    it.each([
        ["nothing", new Uint8Array()],
        ["noise", Uint8Array.from({ length: 4096 }, (_, index) => (index * 7919) % 251)],
        ["a WebM file", new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81])],
    ])("refuses %s as not an MP4 file", (_, input) => {
        expect(() => flattenMp4(input)).toThrow("Not an MP4 file");
    });

    it.each<[string, () => Uint8Array<ArrayBuffer>, string]>([
        ["a file cut short", () => fixture("chromium-avc1-aac.mp4").subarray(0, 5000), "doesn't fit"],
        ["an ftyp alone", () => makeBox("ftyp", ascii("isom"), u32(0x200)), "it has no moov box"],
        [
            "a fragmented file without fragments",
            () => {
                const input = fixture("chromium-avc1-aac.mp4");
                return input.subarray(0, readBoxes(input)[1].end);
            },
            "it's fragmented, but has no fragments",
        ],
        [
            "samples in the moov as well as in fragments",
            () =>
                makeMp4([{ id: 1, timescale: 1000, fragments: [{ samples: samples(2, 10, 10) }] }], {
                    samplesInMoov: true,
                }),
            "track 1 has samples in the moov box",
        ],
        [
            "a fragment of a track the moov doesn't have",
            () => {
                const input = makeMp4([{ id: 1, timescale: 1000, fragments: [{ samples: samples(2, 10, 10) }] }]);
                const moof = readBoxes(input).find((box) => box.type === "moof")!;
                const tfhd = path(input, moof, "traf", "tfhd");
                input.set(u32(7), tfhd.bodyStart + 4);
                return input;
            },
            "it has a fragment of no track 7",
        ],
        [
            "samples outside the mdat",
            () => {
                const input = makeMp4([{ id: 1, timescale: 1000, fragments: [{ samples: samples(2, 10, 10) }] }]);
                const moof = readBoxes(input).find((box) => box.type === "moof")!;
                const trun = path(input, moof, "traf", "trun");
                input.set(u32(8), trun.bodyStart + 8);
                return input;
            },
            "samples of track 1 lie outside the mdat boxes",
        ],
        [
            "a run that lists more samples than it holds",
            () => {
                const input = makeMp4([{ id: 1, timescale: 1000, fragments: [{ samples: samples(2, 10, 10) }] }]);
                const moof = readBoxes(input).find((box) => box.type === "moof")!;
                const trun = path(input, moof, "traf", "trun");
                input.set(u32(1_000_000), trun.bodyStart + 4);
                return input;
            },
            "a trun box lists more samples than it holds",
        ],
    ])("refuses %s", (_, input, message) => {
        expect(() => flattenMp4(input())).toThrow(message);
    });
});
