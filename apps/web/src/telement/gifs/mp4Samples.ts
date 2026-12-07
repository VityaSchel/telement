/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Reads the video samples of a flat MP4 (`moov` listing every sample, as Telegram keeps its GIFs) for WebCodecs to
 * decode: the codec's setup from the sample entry and each sample's place, time and whether it is a key frame. It
 * reads H.264 (`avc1`, `avc3`) only, which is what Telegram makes of GIFs. The file is untrusted: every box and table
 * is checked against the file's bounds.
 */

/** A video sample: where its bytes are, when it shows and for how long, in microseconds. */
export interface Mp4Sample {
    offset: number;
    size: number;
    timestamp: number;
    duration: number;
    key: boolean;
}

/** The video track of an MP4, as WebCodecs takes it. */
export interface Mp4Video {
    /** The codec string, such as `avc1.64001f`. */
    codec: string;
    /** The codec's setup, the `avcC` box's body. */
    description: Uint8Array;
    width: number;
    height: number;
    /** The samples in decoding order. */
    samples: Mp4Sample[];
}

/** Telegram's GIFs are short; a sample table larger than this is a broken or hostile file. */
const MAX_SAMPLES = 20_000;

interface Box {
    type: string;
    start: number;
    body: number;
    end: number;
}

function fail(message: string): never {
    throw new Error(`Not a readable MP4: ${message}`);
}

class Reader {
    private readonly view: DataView;

    public constructor(public readonly data: Uint8Array) {
        this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    }

    public u8(at: number): number {
        if (at + 1 > this.data.length) fail("a field runs past the end");
        return this.view.getUint8(at);
    }

    public u16(at: number): number {
        if (at + 2 > this.data.length) fail("a field runs past the end");
        return this.view.getUint16(at);
    }

    public u32(at: number): number {
        if (at + 4 > this.data.length) fail("a field runs past the end");
        return this.view.getUint32(at);
    }

    public i32(at: number): number {
        if (at + 4 > this.data.length) fail("a field runs past the end");
        return this.view.getInt32(at);
    }

    public u64(at: number): number {
        const value = this.u32(at) * 2 ** 32 + this.u32(at + 4);
        if (!Number.isSafeInteger(value)) fail("a 64-bit field is too large");
        return value;
    }

    public type(at: number): string {
        return String.fromCharCode(this.u8(at), this.u8(at + 1), this.u8(at + 2), this.u8(at + 3));
    }

    /** The boxes from start to end. */
    public boxes(start: number, end: number): Box[] {
        const boxes: Box[] = [];
        let at = start;
        while (at + 8 <= end) {
            let size = this.u32(at);
            const type = this.type(at + 4);
            let body = at + 8;
            if (size === 1) {
                size = this.u64(at + 8);
                body = at + 16;
            } else if (size === 0) {
                size = end - at;
            }
            if (size < body - at || at + size > end) fail(`the ${type} box runs past its parent`);
            boxes.push({ type, start: at, body, end: at + size });
            at += size;
        }
        return boxes;
    }

    public child(parent: Box, type: string, skip = 0): Box | undefined {
        return this.boxes(parent.body + skip, parent.end).find((box) => box.type === type);
    }

    public require(parent: Box, type: string, skip = 0): Box {
        return this.child(parent, type, skip) ?? fail(`no ${type} box`);
    }
}

/** The pairs of a table whose entries are counts and values, as `stts` and `ctts` list them, one value per sample. */
function runs(file: Reader, box: Box, count: number, signed: boolean): number[] {
    const entries = file.u32(box.body + 4);
    const values: number[] = [];
    for (let i = 0; i < entries; i++) {
        const at = box.body + 8 + i * 8;
        const repeat = file.u32(at);
        const value = signed ? file.i32(at + 4) : file.u32(at + 4);
        if (values.length + repeat > count) fail("a time table lists more samples than there are");
        for (let n = 0; n < repeat; n++) values.push(value);
    }
    return values;
}

function hex(byte: number): string {
    return byte.toString(16).padStart(2, "0");
}

/** The video track's `trak`, by its handler. */
function videoTrack(file: Reader, moov: Box): Box {
    for (const trak of file.boxes(moov.body, moov.end).filter((box) => box.type === "trak")) {
        const mdia = file.child(trak, "mdia");
        const hdlr = mdia && file.child(mdia, "hdlr");
        if (hdlr && file.type(hdlr.body + 8) === "vide") return trak;
    }
    fail("no video track");
}

/**
 * Reads the video track of an MP4 whose `moov` lists its samples.
 *
 * @throws Error when it isn't such an MP4, has no H.264 video, or a table is broken
 */
export function readMp4Video(data: Uint8Array): Mp4Video {
    const file = new Reader(data);
    const moov = file.boxes(0, data.length).find((box) => box.type === "moov") ?? fail("no moov box");
    const trak = videoTrack(file, moov);
    const mdia = file.require(trak, "mdia");
    const mdhd = file.require(mdia, "mdhd");
    const timescale = file.u8(mdhd.body) === 1 ? file.u32(mdhd.body + 20) : file.u32(mdhd.body + 12);
    if (timescale === 0) fail("the track has no timescale");
    const stbl = file.require(file.require(mdia, "minf"), "stbl");

    // The sample entry: its fixed fields, then boxes such as avcC
    const stsd = file.require(stbl, "stsd");
    const [entry] = file.boxes(stsd.body + 8, stsd.end);
    if (!entry || (entry.type !== "avc1" && entry.type !== "avc3")) fail(`unsupported video ${entry?.type ?? "entry"}`);
    const width = file.u16(entry.body + 24);
    const height = file.u16(entry.body + 26);
    const avcC = file.boxes(entry.body + 78, entry.end).find((box) => box.type === "avcC") ?? fail("no avcC box");
    const description = data.slice(avcC.body, avcC.end);
    const codec = `${entry.type}.${hex(file.u8(avcC.body + 1))}${hex(file.u8(avcC.body + 2))}${hex(file.u8(avcC.body + 3))}`;

    // Sizes
    const stsz = file.require(stbl, "stsz");
    const fixedSize = file.u32(stsz.body + 4);
    const count = file.u32(stsz.body + 8);
    if (count === 0 || count > MAX_SAMPLES) fail("too many or no samples");
    const sizes = Array.from({ length: count }, (_, i) => fixedSize || file.u32(stsz.body + 12 + i * 4));

    // Offsets, from the chunks and how many samples each holds
    const stco = file.child(stbl, "stco");
    const co64 = stco ? undefined : file.require(stbl, "co64");
    const chunkCount = file.u32((stco ?? co64!).body + 4);
    const chunkOffset = (i: number): number =>
        stco ? file.u32(stco.body + 8 + i * 4) : file.u64(co64!.body + 8 + i * 8);
    const stsc = file.require(stbl, "stsc");
    const stscEntries = file.u32(stsc.body + 4);
    const offsets: number[] = [];
    for (let e = 0; e < stscEntries && offsets.length < count; e++) {
        const at = stsc.body + 8 + e * 12;
        const firstChunk = file.u32(at) - 1;
        const perChunk = file.u32(at + 4);
        const lastChunk = e + 1 < stscEntries ? file.u32(at + 12) - 1 : chunkCount;
        if (firstChunk < 0 || lastChunk > chunkCount || perChunk === 0) fail("a broken sample-to-chunk table");
        for (let chunk = firstChunk; chunk < lastChunk && offsets.length < count; chunk++) {
            let offset = chunkOffset(chunk);
            for (let n = 0; n < perChunk && offsets.length < count; n++) {
                offsets.push(offset);
                offset += sizes[offsets.length - 1];
            }
        }
    }
    if (offsets.length !== count) fail("the chunks hold fewer samples than listed");

    // Times: decoding times from stts, shown times with ctts's offsets
    const durations = runs(file, file.require(stbl, "stts"), count, false);
    if (durations.length !== count) fail("the time table lists fewer samples than there are");
    const cttsBox = file.child(stbl, "ctts");
    const shifts = cttsBox ? runs(file, cttsBox, count, file.u8(cttsBox.body) === 1) : [];
    const stss = file.child(stbl, "stss");
    const keys = stss
        ? new Set(Array.from({ length: file.u32(stss.body + 4) }, (_, i) => file.u32(stss.body + 8 + i * 4) - 1))
        : undefined;

    const toMicros = (units: number): number => Math.round((units * 1_000_000) / timescale);
    const samples: Mp4Sample[] = [];
    let decodeTime = 0;
    for (let i = 0; i < count; i++) {
        if (offsets[i] + sizes[i] > data.length) fail("a sample runs past the end");
        samples.push({
            offset: offsets[i],
            size: sizes[i],
            timestamp: toMicros(decodeTime + (shifts[i] ?? 0)),
            duration: toMicros(durations[i]),
            key: keys ? keys.has(i) : true,
        });
        decodeTime += durations[i];
    }
    if (!samples[0].key) fail("the video doesn't start with a key frame");
    return { codec, description, width, height, samples };
}
