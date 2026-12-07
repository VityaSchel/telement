/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { GifFrame } from "../../BasePlatform";

/** Frames go to the desktop app in parts of about this many bytes, so only a part is held at a time. */
export const FRAME_PART_BYTES = 16 * 1024 * 1024;

/** The bytes before a frame's pixels in the helper's raw frames: how long it shows in seconds, a little-endian f64. */
const DURATION_BYTES = 8;

/**
 * Packs frames into the records the media helper's raw frames format holds after its header (`frames.rs`), a part of
 * about {@link FRAME_PART_BYTES} at a time, each part whole records.
 *
 * @yields each part, a run of whole records
 * @throws Error when a frame isn't width × height pixels or has no positive duration
 */
export async function* frameRecordParts(
    width: number,
    height: number,
    frames: AsyncIterable<GifFrame>,
): AsyncGenerator<Uint8Array<ArrayBuffer>> {
    const pixelBytes = width * height * 4;
    const recordBytes = DURATION_BYTES + pixelBytes;
    const perPart = Math.max(1, Math.floor(FRAME_PART_BYTES / recordBytes));
    let part = new Uint8Array(perPart * recordBytes);
    let count = 0;
    for await (const frame of frames) {
        if (frame.rgba.byteLength !== pixelBytes) throw new Error("A frame isn't the size of the others");
        if (!(frame.duration > 0) || !Number.isFinite(frame.duration)) throw new Error("A frame has no duration");
        const at = count * recordBytes;
        new DataView(part.buffer, at, DURATION_BYTES).setFloat64(0, frame.duration, true);
        part.set(frame.rgba, at + DURATION_BYTES);
        if (++count === perPart) {
            yield part;
            part = new Uint8Array(perPart * recordBytes);
            count = 0;
        }
    }
    if (count > 0) yield part.slice(0, count * recordBytes);
}
