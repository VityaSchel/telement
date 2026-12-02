/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Writes a WebM file of one video track, kept whole in memory, as Telement's converted stickers need: the frames of a
 * VP9 encoder and, for a video with transparency, the frames of a second encoder that encoded its alpha channel as a
 * picture of its own, which WebM keeps beside each frame as Matroska's alpha (`AlphaMode` 1 and a `BlockAdditional`
 * with the ID 1). This is how libvpx and FFmpeg write VP9 with alpha, and what Chromium plays as such. Every size is
 * known before it is written, so the file has no unknown sizes, no cues and no seek head, which a few seconds in one
 * cluster don't need.
 */

/** One frame of the video. */
export interface WebmFrame {
    /** The encoded frame. */
    data: Uint8Array;
    /** The encoded frame of its alpha channel, for a video with transparency. */
    alpha?: Uint8Array;
    /** Whether the frame can be decoded on its own; the first frame must be. */
    keyFrame: boolean;
    /** When the frame shows, in microseconds from the start, as WebCodecs gives it. */
    timestamp: number;
}

/** A video to write as WebM. */
export interface WebmVideo {
    /** The codec, as Matroska names it, such as `V_VP9`. */
    codec: string;
    width: number;
    height: number;
    /** How long each frame shows, in microseconds. */
    frameDuration: number;
    /** The frames in the order they show. */
    frames: WebmFrame[];
}

const ID = {
    EBML: 0x1a45dfa3,
    EBMLVersion: 0x4286,
    EBMLReadVersion: 0x42f7,
    EBMLMaxIDLength: 0x42f2,
    EBMLMaxSizeLength: 0x42f3,
    DocType: 0x4282,
    DocTypeVersion: 0x4287,
    DocTypeReadVersion: 0x4285,
    Segment: 0x18538067,
    Info: 0x1549a966,
    TimestampScale: 0x2ad7b1,
    Duration: 0x4489,
    MuxingApp: 0x4d80,
    WritingApp: 0x5741,
    Tracks: 0x1654ae6b,
    TrackEntry: 0xae,
    TrackNumber: 0xd7,
    TrackUID: 0x73c5,
    TrackType: 0x83,
    FlagLacing: 0x9c,
    CodecID: 0x86,
    DefaultDuration: 0x23e383,
    MaxBlockAdditionID: 0x55ee,
    Video: 0xe0,
    PixelWidth: 0xb0,
    PixelHeight: 0xba,
    AlphaMode: 0x53c0,
    Cluster: 0x1f43b675,
    Timestamp: 0xe7,
    SimpleBlock: 0xa3,
    BlockGroup: 0xa0,
    Block: 0xa1,
    ReferenceBlock: 0xfb,
    BlockAdditions: 0x75a1,
    BlockMore: 0xa6,
    BlockAddID: 0xee,
    BlockAdditional: 0xa5,
} as const;

/** Timestamps count milliseconds, Matroska's default scale. */
const TIMESTAMP_SCALE = 1_000_000;
/** The track's number, which every block names in one byte. */
const TRACK_NUMBER = 1;
const VIDEO_TRACK = 1;
/** The ID of the block additions that hold the alpha channel. */
const ALPHA_ADDITION = 1;
/** A block's timestamp is a signed 16-bit offset from its cluster's, so a cluster spans half a minute at most. */
const MAX_CLUSTER_SPAN_MS = 30_000;
const KEY_FRAME_FLAG = 0x80;
const APP = "Telement";

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let offset = 0;
    for (const part of parts) {
        out.set(part, offset);
        offset += part.length;
    }
    return out;
}

/** An unsigned integer in as few big-endian bytes as it needs, at least one. */
function uintBytes(value: number): Uint8Array {
    const bytes: number[] = [];
    let rest = value;
    do {
        bytes.unshift(rest % 256);
        rest = Math.floor(rest / 256);
    } while (rest > 0);
    return new Uint8Array(bytes);
}

/**
 * An element's size as EBML's variable-length integer, in as few bytes as it needs. A value of all ones in its bits
 * means an unknown size, so each length holds one less than its bits could.
 */
export function ebmlSize(size: number): Uint8Array {
    if (!Number.isSafeInteger(size) || size < 0) throw new RangeError(`Not an element size: ${size}`);
    for (let length = 1; length <= 8; length++) {
        if (size < 2 ** (7 * length) - 1) {
            const bytes = new Uint8Array(length);
            let rest = size;
            for (let index = length - 1; index >= 0; index--) {
                bytes[index] = rest % 256;
                rest = Math.floor(rest / 256);
            }
            bytes[0] |= 0x80 >> (length - 1);
            return bytes;
        }
    }
    throw new RangeError(`Element too large: ${size}`);
}

function element(id: number, ...children: Uint8Array[]): Uint8Array {
    const body = concat(children);
    return concat([uintBytes(id), ebmlSize(body.length), body]);
}

const uint = (id: number, value: number): Uint8Array => element(id, uintBytes(value));
const text = (id: number, value: string): Uint8Array => element(id, new TextEncoder().encode(value));

function float(id: number, value: number): Uint8Array {
    const bytes = new Uint8Array(8);
    new DataView(bytes.buffer).setFloat64(0, value);
    return element(id, bytes);
}

function int16(value: number): Uint8Array {
    const bytes = new Uint8Array(2);
    new DataView(bytes.buffer).setInt16(0, value);
    return bytes;
}

/** A block's header: its track as a one-byte size-like number, its offset from the cluster, and its flags. */
function blockHeader(offset: number, flags: number): Uint8Array {
    return concat([ebmlSize(TRACK_NUMBER), int16(offset), new Uint8Array([flags])]);
}

function header(): Uint8Array {
    return element(
        ID.EBML,
        uint(ID.EBMLVersion, 1),
        uint(ID.EBMLReadVersion, 1),
        uint(ID.EBMLMaxIDLength, 4),
        uint(ID.EBMLMaxSizeLength, 8),
        text(ID.DocType, "webm"),
        // Block additions and the alpha mode are part of version 4
        uint(ID.DocTypeVersion, 4),
        uint(ID.DocTypeReadVersion, 2),
    );
}

function tracks(video: WebmVideo, alpha: boolean): Uint8Array {
    const picture = [uint(ID.PixelWidth, video.width), uint(ID.PixelHeight, video.height)];
    if (alpha) picture.push(uint(ID.AlphaMode, 1));
    const entry = [
        uint(ID.TrackNumber, TRACK_NUMBER),
        uint(ID.TrackUID, 1),
        uint(ID.TrackType, VIDEO_TRACK),
        uint(ID.FlagLacing, 0),
        text(ID.CodecID, video.codec),
        uint(ID.DefaultDuration, Math.round(video.frameDuration * 1000)),
    ];
    if (alpha) entry.push(uint(ID.MaxBlockAdditionID, ALPHA_ADDITION));
    entry.push(element(ID.Video, ...picture));
    return element(ID.Tracks, element(ID.TrackEntry, ...entry));
}

/**
 * A frame as a block of its cluster: a simple block, or, with an alpha channel, a block group that holds it as a block
 * addition, where a frame that isn't a key frame names the frame before it as its reference, as block groups have no
 * key frame flag.
 */
function block(frame: WebmFrame, offset: number, previousOffset: number | undefined): Uint8Array {
    if (!frame.alpha) {
        return element(ID.SimpleBlock, blockHeader(offset, frame.keyFrame ? KEY_FRAME_FLAG : 0), frame.data);
    }
    const parts = [element(ID.Block, blockHeader(offset, 0), frame.data)];
    if (!frame.keyFrame) {
        parts.push(element(ID.ReferenceBlock, int16((previousOffset ?? offset) - offset)));
    }
    parts.push(
        element(
            ID.BlockAdditions,
            element(ID.BlockMore, uint(ID.BlockAddID, ALPHA_ADDITION), element(ID.BlockAdditional, frame.alpha)),
        ),
    );
    return element(ID.BlockGroup, ...parts);
}

/**
 * The frames in clusters: a new cluster starts at each key frame, and before a block's offset outgrows its 16 bits.
 */
function clusters(frames: WebmFrame[]): Uint8Array[] {
    const written: Uint8Array[] = [];
    let start = 0;
    let blocks: Uint8Array[] = [];
    let previous: number | undefined;
    const close = (): void => {
        if (blocks.length > 0) written.push(element(ID.Cluster, uint(ID.Timestamp, start), ...blocks));
        blocks = [];
        previous = undefined;
    };
    for (const frame of frames) {
        const time = Math.round(frame.timestamp / 1000);
        if (blocks.length === 0 || frame.keyFrame || time - start > MAX_CLUSTER_SPAN_MS) {
            close();
            start = time;
        }
        const offset = time - start;
        blocks.push(block(frame, offset, previous));
        previous = offset;
    }
    close();
    return written;
}

/**
 * Writes a video as a WebM file. With an alpha frame beside every frame, the track has transparency; frames must then
 * all have one.
 *
 * @throws RangeError when there are no frames, the first isn't a key frame, or only some frames have alpha
 */
export function writeWebm(video: WebmVideo): Uint8Array<ArrayBuffer> {
    const { frames } = video;
    if (frames.length === 0 || !frames[0].keyFrame) throw new RangeError("A video starts with a key frame");
    const alpha = frames[0].alpha !== undefined;
    if (frames.some((frame) => (frame.alpha !== undefined) !== alpha)) {
        throw new RangeError("Either every frame has alpha or none has");
    }
    const last = frames[frames.length - 1];
    const durationMs = (last.timestamp + video.frameDuration) / 1000;
    const info = element(
        ID.Info,
        uint(ID.TimestampScale, TIMESTAMP_SCALE),
        float(ID.Duration, durationMs),
        text(ID.MuxingApp, APP),
        text(ID.WritingApp, APP),
    );
    return concat([header(), element(ID.Segment, info, tracks(video, alpha), ...clusters(frames))]);
}
