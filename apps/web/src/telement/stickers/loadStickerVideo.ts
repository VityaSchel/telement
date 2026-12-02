/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { fitWithin } from "./stickerSize";

/** The largest video sticker: twice Telegram's 256 KB, as a file added by hand may be a little larger. */
export const MAX_VIDEO_BYTES = 512 * 1024;

/** Above this a video sticker is worth a warning: Telegram's take 256 KB at most. */
export const LARGE_VIDEO_BYTES = 256 * 1024;

/** The longest side of a video sticker, as on Telegram. */
export const MAX_VIDEO_SIDE = 512;

/** The longest a video sticker may play, in seconds, as on Telegram, with a little to spare for its last frame. */
export const MAX_VIDEO_SECONDS = 3;
const DURATION_SLACK_SECONDS = 0.05;

/** How long a video may take to load before it is given up as unreadable. */
export const VIDEO_LOAD_TIMEOUT_MS = 10_000;

/** EBML's magic number, which every Matroska and WebM file starts with. */
const EBML_ID = 0x1a45dfa3;
const DOC_TYPE_ID = 0x4282;
/** How much of the file is read for its EBML header, which is a few dozen bytes. */
const HEADER_BYTES = 64;

/**
 * Reads an EBML element's ID or size at `offset`: its length is told by the first byte's leading zeros. IDs keep their
 * marker bit, sizes don't.
 */
function readVint(bytes: Uint8Array, offset: number, keepMarker: boolean): { value: number; length: number } | null {
    const first = bytes[offset];
    if (first === undefined || first === 0) return null;
    const length = Math.clz32(first) - 23;
    if (offset + length > bytes.length) return null;
    let value = keepMarker ? first : first & (0xff >> length);
    for (let index = 1; index < length; index++) value = value * 256 + bytes[offset + index];
    return { value, length };
}

/**
 * The document type the EBML header at the start of a file names, such as "webm" or "matroska", or `undefined` for a
 * file that doesn't start with one.
 */
export function ebmlDocType(head: Uint8Array): string | undefined {
    const id = readVint(head, 0, true);
    if (id?.value !== EBML_ID) return undefined;
    const size = readVint(head, id.length, false);
    if (!size) return undefined;
    const end = Math.min(head.length, id.length + size.length + size.value);
    let offset = id.length + size.length;
    while (offset < end) {
        const childId = readVint(head, offset, true);
        const childSize = childId && readVint(head, offset + childId.length, false);
        if (!childId || !childSize) return undefined;
        const start = offset + childId.length + childSize.length;
        if (childId.value === DOC_TYPE_ID) {
            return String.fromCharCode(...head.subarray(start, Math.min(end, start + childSize.value))).replace(
                /\0+$/,
                "",
            );
        }
        offset = start + childSize.value;
    }
    return undefined;
}

/** Whether a file starts with the EBML header of a WebM file. */
export async function isWebm(file: Blob): Promise<boolean> {
    return ebmlDocType(new Uint8Array(await file.slice(0, HEADER_BYTES).arrayBuffer())) === "webm";
}

/**
 * Why a video can't become a sticker, told by {@link loadStickerVideo}.
 */
export enum StickerVideoError {
    /** The browser couldn't play it, or it didn't load in time. */
    Unreadable = "unreadable",
    /** Wider or taller than {@link MAX_VIDEO_SIDE}. */
    TooBig = "too_big",
    /** Longer than {@link MAX_VIDEO_SECONDS}. */
    TooLong = "too_long",
}

/**
 * A video that can't become a sticker, and why.
 */
export class StickerVideoProblem extends Error {
    public constructor(public readonly reason: StickerVideoError) {
        super(`The video can't become a sticker: ${reason}`);
        this.name = "StickerVideoProblem";
    }
}

/**
 * A video sticker as it played: its size, how long it lasts, and its first frame, drawn at most `stillSide` on its
 * longest side.
 */
export interface LoadedStickerVideo {
    width: number;
    height: number;
    duration: number;
    still: HTMLCanvasElement;
}

/** Resolves once the video fires `ready`, and rejects when it fires `error` or the signal fires. */
function once(video: HTMLVideoElement, ready: string, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        const done = (): void => {
            video.removeEventListener(ready, onReady);
            video.removeEventListener("error", onError);
            signal.removeEventListener("abort", onError);
        };
        const onReady = (): void => {
            done();
            resolve();
        };
        const onError = (): void => {
            done();
            reject(new StickerVideoProblem(StickerVideoError.Unreadable));
        };
        if (signal.aborted) return onError();
        video.addEventListener(ready, onReady);
        video.addEventListener("error", onError);
        signal.addEventListener("abort", onError);
    });
}

/**
 * Plays a video sticker's file in a muted video element, outside the page, to read its size and length and draw its
 * first frame, giving up after {@link VIDEO_LOAD_TIMEOUT_MS}. A file without a length in its header (as recorders
 * write them) is sought to its end, which makes the browser find it.
 *
 * @throws StickerVideoProblem when the video doesn't play in time, or is larger or longer than a sticker may be
 */
export async function loadStickerVideo(file: Blob, stillSide: number): Promise<LoadedStickerVideo> {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const signal = AbortSignal.timeout(VIDEO_LOAD_TIMEOUT_MS);
    try {
        video.muted = true;
        video.playsInline = true;
        video.preload = "auto";
        const loaded = once(video, "loadeddata", signal);
        video.src = url;
        await loaded;

        if (!Number.isFinite(video.duration)) {
            const known = once(video, "durationchange", signal);
            video.currentTime = Number.MAX_SAFE_INTEGER;
            await known;
        }
        const { videoWidth: width, videoHeight: height, duration } = video;
        if (!width || !height || !Number.isFinite(duration))
            throw new StickerVideoProblem(StickerVideoError.Unreadable);
        if (Math.max(width, height) > MAX_VIDEO_SIDE) throw new StickerVideoProblem(StickerVideoError.TooBig);
        if (duration > MAX_VIDEO_SECONDS + DURATION_SLACK_SECONDS) {
            throw new StickerVideoProblem(StickerVideoError.TooLong);
        }

        // The frame shown once the first is sought, as the one loaded first may not be drawn yet
        const sought = once(video, "seeked", signal);
        video.currentTime = 0;
        await sought;
        const size = fitWithin(width, height, stillSide);
        const still = Object.assign(document.createElement("canvas"), size);
        const context = still.getContext("2d");
        if (!context) throw new StickerVideoProblem(StickerVideoError.Unreadable);
        context.imageSmoothingQuality = "high";
        context.drawImage(video, 0, 0, size.width, size.height);
        return { width, height, duration, still };
    } finally {
        video.removeAttribute("src");
        video.load();
        URL.revokeObjectURL(url);
    }
}
