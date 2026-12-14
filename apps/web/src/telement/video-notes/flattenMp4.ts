/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Rewrites a fragmented MP4, as Chromium's MediaRecorder writes it, into a flat one: `ftyp`, then a `moov` that lists
 * every sample, then one `mdat` that holds them. Chromium writes a `moov` with empty sample tables and wrong lengths
 * (none in `mvhd`, the first fragment's in `tkhd` and `mdhd`), then a `moof` and an `mdat` for each key frame. Players
 * that trust the `moov`, such as Firefox and Media3 on Element X Android, then take the first fragment's length for the
 * video's and can't seek. The samples are copied as they are, without decoding: each track run of a fragment becomes a
 * chunk of the new `mdat`, and the sample tables and lengths come from the track runs. Sample entries (`stsd`, with the
 * codec's setup) are kept byte for byte.
 */

/** A flat MP4 and its length. */
export interface FlatMp4 {
    /** The file, `ftyp moov mdat`, playable and seekable everywhere. */
    data: Uint8Array<ArrayBuffer>;
    /** Length of the longest track, in milliseconds, from its samples. */
    durationMs: number;
}

/** A box of the file: its type, and where it starts, where its body after the header starts, and where it ends. */
interface Box {
    type: string;
    start: number;
    bodyStart: number;
    end: number;
}

/** What a track fragment's samples have unless their track run says otherwise. */
interface SampleDefaults {
    descriptionIndex: number;
    duration: number;
    size: number;
    flags: number;
}

/** The samples of a track run, which lie together in the input and become a chunk of the output. */
interface Chunk {
    /** Where the samples start in the input. */
    source: number;
    length: number;
    samples: number;
    descriptionIndex: number;
    /** Where the samples start in the output's `mdat`, after its header. */
    offset: number;
}

/** A track of the movie and the samples its fragments hold. */
interface Track {
    id: number;
    trak: Box;
    timescale: number;
    defaults: SampleDefaults;
    /** Where the track's presentation starts in its media, from the recording's edit list. */
    mediaStart: number;
    /** The decode time of the track's first sample, in its timescale. */
    startTime: number;
    /** The decode time after its last sample. */
    endTime: number;
    durations: number[];
    sizes: number[];
    compositionOffsets: number[];
    /** The samples that decode on their own, numbered from 1. */
    syncSamples: number[];
    chunks: Chunk[];
}

/** How long a track lasts, and the edit list it needs. */
interface TrackTiming {
    /** The length of its samples, in its timescale. */
    mediaDuration: number;
    /** Its length in the movie, in the movie's timescale. */
    movieDuration: number;
    seconds: number;
    /** The edit list's entries as segment duration and media time, or none. */
    edits: [number, number][];
}

const TFHD = {
    baseDataOffset: 0x1,
    descriptionIndex: 0x2,
    duration: 0x8,
    size: 0x10,
    flags: 0x20,
    baseIsMoof: 0x20000,
};
const TRUN = {
    dataOffset: 0x1,
    firstSampleFlags: 0x4,
    duration: 0x100,
    size: 0x200,
    flags: 0x400,
    compositionOffset: 0x800,
};
/** The bit of a sample's flags that says it doesn't decode on its own. */
const NON_SYNC_SAMPLE = 0x10000;
/** Where the duration lies in the body of the boxes that have one, for version 0 and version 1. */
const DURATION_OFFSET: Record<string, [number, number]> = { mvhd: [16, 24], mdhd: [16, 24], tkhd: [20, 28] };
const MAX_UINT32 = 0xffffffff;

function fail(message: string): never {
    throw new Error(`Can't flatten the MP4: ${message}`);
}

function fourCC(data: Uint8Array, at: number): string {
    return String.fromCharCode(data[at], data[at + 1], data[at + 2], data[at + 3]);
}

function ascii(text: string): Uint8Array {
    return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

/** Reads a box's body field by field. */
class BodyReader {
    private position: number;

    public constructor(
        private readonly view: DataView,
        private readonly box: Box,
    ) {
        this.position = box.bodyStart;
    }

    public get remaining(): number {
        return this.box.end - this.position;
    }

    public get fileLength(): number {
        return this.view.byteLength;
    }

    private take(bytes: number): number {
        if (bytes > this.remaining) fail(`its ${this.box.type} box ends early`);
        this.position += bytes;
        return this.position - bytes;
    }

    public skip(bytes: number): void {
        this.take(bytes);
    }

    public u32(): number {
        return this.view.getUint32(this.take(4));
    }

    public i32(): number {
        return this.view.getInt32(this.take(4));
    }

    public u64(): number {
        const value = this.view.getBigUint64(this.take(8));
        if (value > BigInt(Number.MAX_SAFE_INTEGER)) fail(`its ${this.box.type} box holds a number too large`);
        return Number(value);
    }

    public i64(): number {
        return Number(this.view.getBigInt64(this.take(8)));
    }

    /** A full box's version and flags. */
    public versionAndFlags(): [number, number] {
        const word = this.u32();
        return [word >>> 24, word & 0xffffff];
    }
}

/** The input, read box by box. */
class Mp4Source {
    private readonly view: DataView;

    public constructor(public readonly data: Uint8Array) {
        this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    }

    /** The boxes in a box's body, or at the top of the file. */
    public boxes(parent?: Box): Box[] {
        const boxes: Box[] = [];
        const end = parent?.end ?? this.data.length;
        let position = parent?.bodyStart ?? 0;
        while (position < end) {
            if (end - position < 8) fail(`it has ${end - position} bytes left over where a box should start`);
            const type = fourCC(this.data, position + 4);
            let size = this.view.getUint32(position);
            let bodyStart = position + 8;
            if (size === 1) {
                if (end - position < 16) fail(`its ${type} box ends early`);
                size = Number(this.view.getBigUint64(position + 8));
                bodyStart += 8;
            } else if (size === 0) {
                // A size of 0 means the box runs to the end
                size = end - position;
            }
            if (size < bodyStart - position || size > end - position) fail(`its ${type} box doesn't fit where it is`);
            boxes.push({ type, start: position, bodyStart, end: position + size });
            position += size;
        }
        return boxes;
    }

    public children(parent: Box, type: string): Box[] {
        return this.boxes(parent).filter((child) => child.type === type);
    }

    public child(parent: Box, type: string): Box | undefined {
        return this.boxes(parent).find((child) => child.type === type);
    }

    public require(parent: Box, type: string): Box {
        return this.child(parent, type) ?? fail(`its ${parent.type} box has no ${type} box`);
    }

    /** The whole box, header and all. */
    public bytes(box: Box): Uint8Array {
        return this.data.subarray(box.start, box.end);
    }

    public read(box: Box): BodyReader {
        return new BodyReader(this.view, box);
    }
}

/** The timescale and duration of an `mvhd` or `mdhd` box, which lay them out alike. */
function readHeader(file: Mp4Source, header: Box): { timescale: number; duration: number } {
    const reader = file.read(header);
    const [version] = reader.versionAndFlags();
    reader.skip(version === 1 ? 16 : 8);
    const timescale = reader.u32();
    const duration = version === 1 ? reader.u64() : reader.u32();
    if (timescale === 0) fail(`its ${header.type} box has a timescale of 0`);
    return { timescale, duration };
}

function readTrackId(file: Mp4Source, tkhd: Box): number {
    const reader = file.read(tkhd);
    const [version] = reader.versionAndFlags();
    reader.skip(version === 1 ? 16 : 8);
    return reader.u32();
}

/** Where a track's presentation starts in its media: the media time of its edit list's first edit that shows any. */
function readMediaStart(file: Mp4Source, trak: Box): number {
    const edts = file.child(trak, "edts");
    const elst = edts && file.child(edts, "elst");
    if (!elst) return 0;
    const reader = file.read(elst);
    const [version] = reader.versionAndFlags();
    const count = reader.u32();
    for (let index = 0; index < count; index++) {
        reader.skip(version === 1 ? 8 : 4);
        const mediaTime = version === 1 ? reader.i64() : reader.i32();
        reader.skip(4);
        // A media time of -1 is an empty edit, which shows nothing
        if (mediaTime >= 0) return mediaTime;
    }
    return 0;
}

function readTracks(file: Mp4Source, moov: Box): Track[] {
    const defaults = new Map<number, SampleDefaults>();
    const mvex = file.child(moov, "mvex");
    for (const trex of mvex ? file.children(mvex, "trex") : []) {
        const reader = file.read(trex);
        reader.versionAndFlags();
        const id = reader.u32();
        defaults.set(id, {
            descriptionIndex: reader.u32(),
            duration: reader.u32(),
            size: reader.u32(),
            flags: reader.u32(),
        });
    }
    return file.children(moov, "trak").map((trak) => {
        const id = readTrackId(file, file.require(trak, "tkhd"));
        const mdia = file.require(trak, "mdia");
        const stbl = file.require(file.require(mdia, "minf"), "stbl");
        const sizes = file.child(stbl, "stsz") ?? file.child(stbl, "stz2");
        if (sizes) {
            const reader = file.read(sizes);
            reader.skip(8);
            if (reader.u32() > 0) fail(`track ${id} has samples in the moov box as well as in fragments`);
        }
        return {
            id,
            trak,
            timescale: readHeader(file, file.require(mdia, "mdhd")).timescale,
            defaults: defaults.get(id) ?? { descriptionIndex: 1, duration: 0, size: 0, flags: 0 },
            mediaStart: readMediaStart(file, trak),
            startTime: 0,
            endTime: 0,
            durations: [],
            sizes: [],
            compositionOffsets: [],
            syncSamples: [],
            chunks: [],
        };
    });
}

/**
 * Moves a track's clock to the decode time of a fragment. Chromium can't know how long a fragment's last sample lasts
 * when it writes the fragment, and writes a guess there (21 ms for audio, 33 ms for video); the next fragment's decode
 * time says when it really ended, so the sample lasts until then.
 */
function startFragment(track: Track, time: number): void {
    const last = track.durations.length - 1;
    if (last < 0) {
        track.startTime = time;
        track.endTime = time;
        return;
    }
    const lastStart = track.endTime - track.durations[last];
    if (time > lastStart) {
        track.durations[last] = time - lastStart;
        track.endTime = time;
    }
}

/**
 * The track's last sample has no next fragment to say when it ends, so it lasts as long as the sample before it:
 * exactly so for audio, whose frames all last as long, and about so for video.
 */
function endTrack(track: Track): void {
    const last = track.durations.length - 1;
    if (last < 1) return;
    track.endTime += track.durations[last - 1] - track.durations[last];
    track.durations[last] = track.durations[last - 1];
}

/** Adds a track run's samples to its track, and returns them as a chunk. */
function readTrackRun(reader: BodyReader, track: Track, defaults: SampleDefaults, base: number, next: number): Chunk {
    const [version, flags] = reader.versionAndFlags();
    const count = reader.u32();
    // Without a data offset, the run's samples follow the previous run's
    const source = flags & TRUN.dataOffset ? base + reader.i32() : next;
    const firstFlags = flags & TRUN.firstSampleFlags ? reader.u32() : undefined;
    const fields = [TRUN.duration, TRUN.size, TRUN.flags, TRUN.compositionOffset].filter((field) => flags & field);
    // Each sample takes room in the run or in the file, so a count that outgrows both is corrupt
    if (count * fields.length * 4 > reader.remaining || count * Math.max(defaults.size, 1) > reader.fileLength) {
        fail("a trun box lists more samples than it holds");
    }
    let length = 0;
    for (let index = 0; index < count; index++) {
        const duration = flags & TRUN.duration ? reader.u32() : defaults.duration;
        const size = flags & TRUN.size ? reader.u32() : defaults.size;
        const ownFlags = flags & TRUN.flags ? reader.u32() : defaults.flags;
        // Version 0 of the box has unsigned offsets, version 1 signed ones
        const compositionOffset = flags & TRUN.compositionOffset ? (version === 0 ? reader.u32() : reader.i32()) : 0;
        const sampleFlags = index === 0 && firstFlags !== undefined ? firstFlags : ownFlags;
        track.durations.push(duration);
        track.sizes.push(size);
        track.compositionOffsets.push(compositionOffset);
        if (!(sampleFlags & NON_SYNC_SAMPLE)) track.syncSamples.push(track.sizes.length);
        track.endTime += duration;
        length += size;
    }
    return { source, length, samples: count, descriptionIndex: defaults.descriptionIndex, offset: 0 };
}

/** Adds a fragment's samples to their tracks, and returns its chunks in the order the fragment lists them. */
function readFragment(file: Mp4Source, moof: Box, tracks: Track[], mdats: Box[]): Chunk[] {
    const chunks: Chunk[] = [];
    // Without a base of its own, a track fragment's data follows the previous one's, the first's the start of the moof
    let base = moof.start;
    for (const traf of file.children(moof, "traf")) {
        const header = file.read(file.require(traf, "tfhd"));
        const [, flags] = header.versionAndFlags();
        const id = header.u32();
        const track = tracks.find((candidate) => candidate.id === id) ?? fail(`it has a fragment of no track ${id}`);
        if (flags & TFHD.baseDataOffset) base = header.u64();
        else if (flags & TFHD.baseIsMoof) base = moof.start;
        const defaults: SampleDefaults = {
            descriptionIndex: flags & TFHD.descriptionIndex ? header.u32() : track.defaults.descriptionIndex,
            duration: flags & TFHD.duration ? header.u32() : track.defaults.duration,
            size: flags & TFHD.size ? header.u32() : track.defaults.size,
            flags: flags & TFHD.flags ? header.u32() : track.defaults.flags,
        };
        const tfdt = file.child(traf, "tfdt");
        if (tfdt) {
            const reader = file.read(tfdt);
            const [version] = reader.versionAndFlags();
            startFragment(track, version === 1 ? reader.u64() : reader.u32());
        }
        let next = base;
        for (const trun of file.children(traf, "trun")) {
            const chunk = readTrackRun(file.read(trun), track, defaults, base, next);
            next = chunk.source + chunk.length;
            if (chunk.samples === 0) continue;
            const inMdat = mdats.some((mdat) => chunk.source >= mdat.bodyStart && next <= mdat.end);
            if (!inMdat) fail(`samples of track ${id} lie outside the mdat boxes`);
            chunks.push(chunk);
            track.chunks.push(chunk);
        }
        base = next;
    }
    return chunks;
}

/**
 * How long a track lasts in the flat file. Its samples there start at 0, so a track that started after another keeps
 * its distance from it with an empty edit, and a track whose recording had an edit list keeps the media time it started
 * at, now over all of its samples.
 */
function timeTrack(track: Track, movieTimescale: number, earliestStart: number): TrackTiming {
    const mediaDuration = track.endTime - track.startTime;
    const delay = track.sizes.length > 0 ? track.startTime / track.timescale - earliestStart : 0;
    const shown = Math.max(mediaDuration - track.mediaStart, 0) / track.timescale;
    const delayTicks = Math.round(delay * movieTimescale);
    const shownTicks = Math.round(shown * movieTimescale);
    const edits: [number, number][] = [];
    if (delayTicks > 0) edits.push([delayTicks, -1]);
    if (edits.length > 0 || track.mediaStart > 0) edits.push([shownTicks, track.mediaStart]);
    return { mediaDuration, movieDuration: delayTicks + shownTicks, seconds: delay + shown, edits };
}

/** Big-endian 32-bit integers, a negative one in two's complement as signed fields hold it. */
function uint32s(values: number[]): Uint8Array {
    const bytes = new Uint8Array(values.length * 4);
    const view = new DataView(bytes.buffer);
    values.forEach((value, index) => {
        if (!Number.isInteger(value) || value < -0x80000000 || value > MAX_UINT32) {
            throw new RangeError(`${value} doesn't fit in 32 bits`);
        }
        view.setUint32(index * 4, value >>> 0);
    });
    return bytes;
}

function uint64s(values: number[]): Uint8Array {
    const bytes = new Uint8Array(values.length * 8);
    const view = new DataView(bytes.buffer);
    values.forEach((value, index) => view.setBigUint64(index * 8, BigInt(value)));
    return bytes;
}

function box(type: string, ...parts: Uint8Array[]): Uint8Array {
    const size = parts.reduce((sum, part) => sum + part.length, 8);
    if (size > MAX_UINT32) throw new RangeError(`The ${type} box is too large`);
    const bytes = new Uint8Array(size);
    new DataView(bytes.buffer).setUint32(0, size);
    bytes.set(ascii(type), 4);
    let offset = 8;
    for (const part of parts) {
        bytes.set(part, offset);
        offset += part.length;
    }
    return bytes;
}

/** A box with a version, and flags, which none of the boxes written here sets. */
function fullBox(type: string, version: number, ...parts: Uint8Array[]): Uint8Array {
    return box(type, new Uint8Array([version, 0, 0, 0]), ...parts);
}

/** A copy of a container box with some of its children replaced, by type; a replacement can be none, or several. */
function rewrite(
    file: Mp4Source,
    container: Box,
    replace: Partial<Record<string, (child: Box) => Uint8Array[]>>,
): Uint8Array {
    const children = file.boxes(container).flatMap((child) => replace[child.type]?.(child) ?? [file.bytes(child)]);
    return box(container.type, ...children);
}

/** A copy of an `mvhd`, `tkhd` or `mdhd` box with another duration. */
function withDuration(file: Mp4Source, header: Box, duration: number): Uint8Array {
    const bytes = file.bytes(header).slice();
    const body = header.bodyStart - header.start;
    const version = bytes[body] === 1 ? 1 : 0;
    const field = version === 1 ? uint64s([duration]) : uint32s([duration]);
    const offset = body + DURATION_OFFSET[header.type][version];
    if (offset + field.length > bytes.length) fail(`its ${header.type} box ends early`);
    bytes.set(field, offset);
    return bytes;
}

/** Equal values in a row as `[count, value]` pairs after their number, as `stts` and `ctts` list them. */
function countedRuns(values: number[]): number[] {
    const pairs: number[] = [];
    for (const value of values) {
        if (pairs.length > 0 && pairs[pairs.length - 1] === value) pairs[pairs.length - 2]++;
        else pairs.push(1, value);
    }
    return [pairs.length / 2, ...pairs];
}

/** The chunks as `stsc` lists them: a row from each chunk whose sample count or description differs from the last. */
function chunkRuns(chunks: Chunk[]): number[] {
    const rows: number[] = [];
    chunks.forEach((chunk, index) => {
        const last = rows.length - 3;
        if (last < 0 || rows[last + 1] !== chunk.samples || rows[last + 2] !== chunk.descriptionIndex) {
            rows.push(index + 1, chunk.samples, chunk.descriptionIndex);
        }
    });
    return [rows.length / 3, ...rows];
}

function sampleTable(
    file: Mp4Source,
    stbl: Box,
    track: Track,
    payloadStart: number,
    largeOffsets: boolean,
): Uint8Array {
    const tables = [file.bytes(file.require(stbl, "stsd")), fullBox("stts", 0, uint32s(countedRuns(track.durations)))];
    const offsets = track.compositionOffsets;
    if (offsets.some((offset) => offset !== 0)) {
        tables.push(fullBox("ctts", offsets.some((offset) => offset < 0) ? 1 : 0, uint32s(countedRuns(offsets))));
    }
    // Without a sync sample table, every sample is one
    if (track.syncSamples.length < track.sizes.length) {
        tables.push(fullBox("stss", 0, uint32s([track.syncSamples.length, ...track.syncSamples])));
    }
    tables.push(fullBox("stsc", 0, uint32s(chunkRuns(track.chunks))));
    tables.push(fullBox("stsz", 0, uint32s([0, track.sizes.length, ...track.sizes])));
    const chunkOffsets = track.chunks.map((chunk) => payloadStart + chunk.offset);
    tables.push(
        largeOffsets
            ? fullBox("co64", 0, uint32s([chunkOffsets.length]), uint64s(chunkOffsets))
            : fullBox("stco", 0, uint32s([chunkOffsets.length, ...chunkOffsets])),
    );
    return box("stbl", ...tables);
}

function trackBox(
    file: Mp4Source,
    track: Track,
    timing: TrackTiming,
    payloadStart: number,
    largeOffsets: boolean,
): Uint8Array {
    const edits = timing.edits.flatMap(([duration, mediaTime]) => [duration, mediaTime, 0x10000]);
    const editList =
        timing.edits.length > 0 ? [box("edts", fullBox("elst", 0, uint32s([timing.edits.length, ...edits])))] : [];
    return rewrite(file, track.trak, {
        tkhd: (tkhd) => [withDuration(file, tkhd, timing.movieDuration), ...editList],
        edts: () => [],
        mdia: (mdia) => [
            rewrite(file, mdia, {
                mdhd: (mdhd) => [withDuration(file, mdhd, timing.mediaDuration)],
                minf: (minf) => [
                    rewrite(file, minf, {
                        stbl: (stbl) => [sampleTable(file, stbl, track, payloadStart, largeOffsets)],
                    }),
                ],
            }),
        ],
    });
}

/** The header of the `mdat` box, whose samples follow it; 4 GiB of them or more need a 64-bit size. */
function mdatHeader(payloadLength: number): Uint8Array {
    if (payloadLength + 8 <= MAX_UINT32) return new Uint8Array([...uint32s([payloadLength + 8]), ...ascii("mdat")]);
    return new Uint8Array([...uint32s([1]), ...ascii("mdat"), ...uint64s([payloadLength + 16])]);
}

/** Rewrites a fragmented MP4, as Chromium's MediaRecorder writes it, into a flat one with correct durations. */
export function flattenMp4(input: Uint8Array<ArrayBuffer>): FlatMp4 {
    if (input.length < 8 || fourCC(input, 4) !== "ftyp") throw new Error("Not an MP4 file: it doesn't start with ftyp");
    const file = new Mp4Source(input);
    const top = file.boxes();
    const moov = top.find((child) => child.type === "moov") ?? fail("it has no moov box");
    const mvhd = file.require(moov, "mvhd");
    const movie = readHeader(file, mvhd);
    const fragments = top.filter((child) => child.type === "moof");
    if (fragments.length === 0) {
        if (file.child(moov, "mvex")) fail("it's fragmented, but has no fragments");
        return { data: input, durationMs: Math.round((movie.duration / movie.timescale) * 1000) };
    }

    const tracks = readTracks(file, moov);
    const mdats = top.filter((child) => child.type === "mdat");
    const chunks = fragments.flatMap((moof) => readFragment(file, moof, tracks, mdats));
    if (chunks.length === 0) fail("its fragments hold no samples");
    tracks.forEach(endTrack);
    const starts = tracks.filter((track) => track.sizes.length > 0).map((track) => track.startTime / track.timescale);
    const earliestStart = Math.min(...starts);
    const timings = tracks.map((track) => timeTrack(track, movie.timescale, earliestStart));

    let payloadLength = 0;
    for (const chunk of chunks) {
        chunk.offset = payloadLength;
        payloadLength += chunk.length;
    }
    const ftyp = file.bytes(top[0]);
    const mdat = mdatHeader(payloadLength);
    const movieDuration = Math.max(...timings.map((timing) => timing.movieDuration));
    const movieBox = (payloadStart: number, largeOffsets: boolean): Uint8Array =>
        rewrite(file, moov, {
            mvhd: (box) => [withDuration(file, box, movieDuration)],
            mvex: () => [],
            trak: (trak) => {
                const index = tracks.findIndex((track) => track.trak.start === trak.start);
                return [trackBox(file, tracks[index], timings[index], payloadStart, largeOffsets)];
            },
        });
    // The chunk offsets don't change the moov's size, but whether they need 64 bits does
    let largeOffsets = false;
    let moovLength = movieBox(0, largeOffsets).length;
    if (ftyp.length + moovLength + mdat.length + payloadLength > MAX_UINT32) {
        largeOffsets = true;
        moovLength = movieBox(0, largeOffsets).length;
    }
    const payloadStart = ftyp.length + moovLength + mdat.length;
    const output = new Uint8Array(payloadStart + payloadLength);
    output.set(ftyp);
    output.set(movieBox(payloadStart, largeOffsets), ftyp.length);
    output.set(mdat, ftyp.length + moovLength);
    for (const chunk of chunks) {
        output.set(input.subarray(chunk.source, chunk.source + chunk.length), payloadStart + chunk.offset);
    }
    return { data: output, durationMs: Math.round(Math.max(...timings.map((timing) => timing.seconds)) * 1000) };
}
