/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { GifFrame } from "../../BasePlatform";
import { readMp4Video } from "./mp4Samples";

/** GIFs are made at most this many pixels on their longer side, as GIPHY's and Telegram's are. */
export const GIF_MAX_SIDE = 480;
/** GIFs show at most this many frames a second; frames in between are dropped. */
export const GIF_MAX_FPS = 30;
/** The most decoded pixels a GIF may have, frames times their size: about 40 seconds of 480 × 270 at 30 a second. */
export const GIF_MAX_PIXELS = 160 * 1024 * 1024;

/** Decoded frames wait for the media helper in a queue at most this long. */
const QUEUE_LENGTH = 8;

/** A video's frames, decoded, scaled and ready for the media helper. */
export interface DecodedFrames {
    width: number;
    height: number;
    frames: AsyncIterable<GifFrame>;
}

/** The size within {@link GIF_MAX_SIDE}, keeping the shape. */
export function gifSize(width: number, height: number): { width: number; height: number } {
    const scale = Math.min(1, GIF_MAX_SIDE / Math.max(width, height));
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Promises to wait on until something changes, any number of them at once. */
class Signal {
    private waiting: (() => void)[] = [];

    public wait(): Promise<void> {
        return new Promise((resolve) => this.waiting.push(resolve));
    }

    public notify(): void {
        const waiting = this.waiting;
        this.waiting = [];
        for (const wake of waiting) wake();
    }
}

/**
 * Decodes an MP4's video with the browser's own decoder (WebCodecs), scaled within {@link GIF_MAX_SIDE} and at most
 * {@link GIF_MAX_FPS} frames a second, each frame with how long it shows until the next. Frames are decoded as they
 * are taken, a few ahead, so only a few are held at a time.
 *
 * @throws Error when the file can't be read or decoded, or is too long for a GIF, as the frames are taken
 */
export async function decodeMp4Frames(file: Blob): Promise<DecodedFrames> {
    const data = new Uint8Array(await file.arrayBuffer());
    const video = readMp4Video(data);
    const config: VideoDecoderConfig = {
        codec: video.codec,
        description: video.description,
        codedWidth: video.width,
        codedHeight: video.height,
    };
    if (!(await VideoDecoder.isConfigSupported(config)).supported) throw new Error(`Can't decode ${video.codec}`);
    const { width, height } = gifSize(video.width, video.height);
    if (width * height * video.samples.length > GIF_MAX_PIXELS) throw new Error("Too long for a GIF");

    return { width, height, frames: decodeFrames(data, video, config, width, height) };
}

async function* decodeFrames(
    data: Uint8Array,
    video: ReturnType<typeof readMp4Video>,
    config: VideoDecoderConfig,
    width: number,
    height: number,
): AsyncGenerator<GifFrame> {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("No canvas to scale the frames");

    /** Decoded frames as pixels, with when they show, waiting to be given their durations and taken. */
    const queue: { rgba: Uint8Array; timestamp: number; duration: number }[] = [];
    const changed = new Signal();
    let failure: Error | undefined;
    let lastKept = -Infinity;
    const minGap = 1_000_000 / GIF_MAX_FPS - 500;

    const decoder = new VideoDecoder({
        output: (frame) => {
            try {
                if (frame.timestamp - lastKept >= minGap) {
                    lastKept = frame.timestamp;
                    context.clearRect(0, 0, width, height);
                    context.drawImage(frame, 0, 0, width, height);
                    const { data: pixels } = context.getImageData(0, 0, width, height);
                    queue.push({
                        rgba: new Uint8Array(pixels.buffer),
                        timestamp: frame.timestamp,
                        duration: frame.duration ?? 0,
                    });
                }
            } finally {
                frame.close();
                changed.notify();
            }
        },
        error: (e) => {
            failure = e instanceof Error ? e : new Error(String(e));
            changed.notify();
        },
    });

    decoder.addEventListener("dequeue", () => changed.notify());
    let decoded = false;
    let stopped = false;
    const feed = (async (): Promise<void> => {
        decoder.configure(config);
        for (const sample of video.samples) {
            // The decoder and the frames taken change these while this waits
            for (;;) {
                if (failure || stopped) return;
                if (queue.length < QUEUE_LENGTH && decoder.decodeQueueSize < QUEUE_LENGTH) break;
                await changed.wait();
            }
            decoder.decode(
                new EncodedVideoChunk({
                    type: sample.key ? "key" : "delta",
                    timestamp: sample.timestamp,
                    duration: sample.duration,
                    data: data.subarray(sample.offset, sample.offset + sample.size),
                }),
            );
        }
        await decoder.flush();
    })().then(
        () => {
            decoded = true;
            changed.notify();
        },
        (e) => {
            if (!stopped) failure ??= e instanceof Error ? e : new Error(String(e));
            changed.notify();
        },
    );
    const videoEnd = Math.max(...video.samples.map((sample) => sample.timestamp + sample.duration));

    try {
        let previous: (typeof queue)[number] | undefined;
        let shown = 0;
        for (;;) {
            if (failure) throw failure;
            const next = queue.shift();
            if (next) {
                changed.notify();
                if (previous) {
                    // Frames come in the order they show; a frame shows until the next one
                    const duration = (next.timestamp - previous.timestamp) / 1_000_000;
                    if (duration > 0) {
                        shown++;
                        yield { rgba: previous.rgba, duration };
                    }
                }
                previous = next;
                continue;
            }
            if (decoded) break;
            await changed.wait();
        }
        if (previous) {
            // The last frame kept shows until the video ends, over any dropped after it
            const end = Math.max(videoEnd, previous.timestamp + previous.duration);
            const duration = (end - previous.timestamp) / 1_000_000 || 0.1;
            shown++;
            yield { rgba: previous.rgba, duration };
        }
        if (shown === 0) throw new Error("The video has no frames");
    } finally {
        stopped = true;
        if (decoder.state !== "closed") decoder.close();
        changed.notify();
        await feed;
    }
}
