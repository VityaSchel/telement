/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Converts Telegram's animated stickers (TGS, see `tgs.ts`) to WebM with transparency, as Telement keeps them: their
 * frames drawn by lottie-web's light canvas player, which has no expressions and so never runs code from the file,
 * then encoded with the browser's own VP9 encoder through WebCodecs. Chromium's encoder refuses to keep alpha
 * (`alpha: "keep"` throws "Alpha encoding is not currently supported."), so the alpha channel is encoded by a second
 * encoder as a picture of its own, its luma, and written beside each frame (`webmWriter.ts`), which is how libvpx
 * keeps VP9's alpha and how Chromium plays it. This module is loaded only when a sticker is converted.
 */

import lottie from "lottie-web/build/player/lottie_light_canvas";
import type { AnimationConfigWithData, AnimationItem } from "lottie-web";
import { logger } from "matrix-js-sdk/src/logger";

import { readTgs, type TgsAnimation, TgsError, TgsProblem } from "./tgs";
import { writeWebm, type WebmFrame } from "./webmWriter";
import { fitWithin, STICKER_FILE_SIDE, stickerFileSize } from "./stickerSize";
import { StickerImageError, StickerImageProblem } from "./prepareStickerImage";

/** The most frames a second of a converted sticker: Telegram's animations often play at 60, and half is lighter. */
export const CONVERTED_FRAME_RATE = 30;

/** The size a converted sticker aims for, Telegram's limit on video stickers, lowering its quality to get there. */
export const TARGET_VIDEO_BYTES = 256 * 1024;

/** How long one conversion may take before it is given up. */
export const CONVERSION_TIMEOUT_MS = 20_000;

/** VP9's profile 0 (8 bits, 4:2:0), at level 3.1, which takes 512×512 at 30 frames a second. */
const CODEC = "vp09.00.31.08";
const WEBM_CODEC = "V_VP9";

/**
 * The bitrates tried, in bits a second, for the picture and its alpha channel, until the file is within
 * {@link TARGET_VIDEO_BYTES}. The alpha channel gets more than the picture: Chromium's encoder works in real time, and
 * below that it leaves trails of moving shapes and blocks of haze in the transparent background, which show on a light
 * chat. A fixed quantizer would avoid them but makes files several times larger.
 */
const BITRATES: ReadonlyArray<{ picture: number; alpha: number }> = [
    { picture: 500_000, alpha: 600_000 },
    { picture: 350_000, alpha: 420_000 },
    { picture: 250_000, alpha: 320_000 },
];

/**
 * The share of {@link BITRATES} a smaller sticker gets, by its area against 512×512's, at least this much: a custom
 * emoji of 100×100 needs far fewer bits for the same quality.
 */
const MIN_BITRATE_SHARE = 0.25;

/** How many frames each encoder may hold before the next is drawn. */
const MAX_QUEUED_FRAMES = 4;

/** How many times an animation is encoded to line up the picture's key frames with its alpha's. */
const MAX_KEY_FRAME_PASSES = 4;

/** The frames that one of the two encoders made key frames and the other didn't. */
class KeyFrameMismatch extends Error {
    public constructor(public readonly frames: number[]) {
        super(`The key frames of the picture and its alpha differ at frames ${frames.join(", ")}`);
        this.name = "KeyFrameMismatch";
    }
}

/** The conversions waiting for the one under way, as one at a time keeps the app responsive. */
let queue: Promise<unknown> = Promise.resolve();

function serially<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
}

/** Waits for the browser to handle input and paint between frames. */
function nextTask(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve));
}

/** The size the sticker is drawn at: 512px on its longest side, or its own when smaller and not to be scaled up. */
function outputSize(animation: TgsAnimation, upscale: boolean): { width: number; height: number } {
    const size = upscale
        ? stickerFileSize(animation.width, animation.height)
        : fitWithin(animation.width, animation.height, STICKER_FILE_SIDE);
    // Even sides, as the encoder's 4:2:0 pictures halve them
    return { width: Math.max(2, size.width & ~1), height: Math.max(2, size.height & ~1) };
}

/** Draws the animation's frames, one at a time, into a canvas of the output size. */
class FrameDrawer {
    private readonly canvas: HTMLCanvasElement;
    private readonly context: CanvasRenderingContext2D;
    private readonly animation: AnimationItem;

    public constructor(
        private readonly tgs: TgsAnimation,
        public readonly width: number,
        public readonly height: number,
    ) {
        this.canvas = Object.assign(document.createElement("canvas"), { width, height });
        const context = this.canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new StickerImageProblem(StickerImageError.Unconvertible);
        this.context = context;
        // Without a container, lottie-web draws into the given context, scaled to its canvas, rather than making a
        // canvas of its own in the page; its types require a container all the same.
        this.animation = lottie.loadAnimation({
            renderer: "canvas",
            loop: false,
            autoplay: false,
            animationData: tgs.data,
            rendererSettings: { context, clearCanvas: true, preserveAspectRatio: "xMidYMid meet" },
        } as unknown as AnimationConfigWithData<"canvas">);
    }

    /** Draws the animation as it is `seconds` after its start, and returns the pixels. */
    public draw(seconds: number): ImageData {
        this.animation.goToAndStop(Math.min(seconds * this.tgs.frameRate, this.tgs.frames - 1), true);
        return this.context.getImageData(0, 0, this.width, this.height);
    }

    public destroy(): void {
        this.animation.destroy();
    }
}

/** Collects an encoder's output, in order, and the first error it reports. */
class EncoderOutput {
    public readonly chunks: EncodedVideoChunk[] = [];
    public error?: DOMException;
    public readonly encoder: VideoEncoder;

    public constructor(config: VideoEncoderConfig) {
        this.encoder = new VideoEncoder({
            output: (chunk) => this.chunks.push(chunk),
            error: (error) => (this.error ??= error),
        });
        this.encoder.configure(config);
    }
}

function chunkBytes(chunk: EncodedVideoChunk): Uint8Array {
    const bytes = new Uint8Array(chunk.byteLength);
    chunk.copyTo(bytes);
    return bytes;
}

/**
 * The alpha channel of the pixels as a 4:2:0 picture whose luma is the alpha and whose colour is neutral, which is
 * what VP9's alpha holds.
 */
function alphaPicture(pixels: ImageData): Uint8Array<ArrayBuffer> {
    const { width, height, data } = pixels;
    const lumaSize = width * height;
    const chromaSize = (width / 2) * (height / 2);
    const picture = new Uint8Array(lumaSize + 2 * chromaSize);
    for (let pixel = 0, alpha = 3; pixel < lumaSize; pixel++, alpha += 4) picture[pixel] = data[alpha];
    picture.fill(128, lumaSize);
    return picture;
}

/**
 * Encodes the frames at one quality: each picture by one encoder (its alpha left out) and its alpha by another, the
 * frames given made key frames in both, and writes them as WebM.
 *
 * @throws KeyFrameMismatch when an encoder started a key frame of its own that the other didn't
 */
async function encode(
    drawer: FrameDrawer,
    frameCount: number,
    frameRate: number,
    bitrates: (typeof BITRATES)[number],
    keyFrames: ReadonlySet<number>,
    signal: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
    const { width, height } = drawer;
    const config: VideoEncoderConfig = { codec: CODEC, width, height, framerate: frameRate };
    const share = Math.max(MIN_BITRATE_SHARE, (width * height) / (STICKER_FILE_SIDE * STICKER_FILE_SIDE));
    const picture = new EncoderOutput({ ...config, bitrate: Math.round(bitrates.picture * share) });
    // Tuned as for screen content, whose flat areas and sharp edges an alpha channel is made of
    const alpha = new EncoderOutput({ ...config, bitrate: Math.round(bitrates.alpha * share), contentHint: "text" });
    const frameDuration = Math.round(1_000_000 / frameRate);
    try {
        for (let index = 0; index < frameCount; index++) {
            signal.throwIfAborted();
            const pixels = drawer.draw(index / frameRate);
            const timestamp = index * frameDuration;
            const keyFrame = keyFrames.has(index);
            const frames = [
                new VideoFrame(pixels.data, {
                    format: "RGBX",
                    codedWidth: width,
                    codedHeight: height,
                    timestamp,
                    duration: frameDuration,
                }),
                new VideoFrame(alphaPicture(pixels), {
                    format: "I420",
                    codedWidth: width,
                    codedHeight: height,
                    timestamp,
                    duration: frameDuration,
                }),
            ];
            picture.encoder.encode(frames[0], { keyFrame });
            alpha.encoder.encode(frames[1], { keyFrame });
            for (const frame of frames) frame.close();
            await nextTask();
            while (picture.encoder.encodeQueueSize + alpha.encoder.encodeQueueSize > MAX_QUEUED_FRAMES) {
                signal.throwIfAborted();
                await nextTask();
            }
            if (picture.error ?? alpha.error) throw picture.error ?? alpha.error;
        }
        await Promise.all([picture.encoder.flush(), alpha.encoder.flush()]);
    } finally {
        for (const output of [picture, alpha]) if (output.encoder.state !== "closed") output.encoder.close();
    }
    if (picture.error ?? alpha.error) throw picture.error ?? alpha.error;

    // The encoders give one chunk a frame, in order; anything else would pair the wrong alpha with a picture
    if (picture.chunks.length !== frameCount || alpha.chunks.length !== frameCount) {
        throw new Error(`Expected ${frameCount} frames, got ${picture.chunks.length} and ${alpha.chunks.length}`);
    }
    // Each encoder may start a key frame of its own at a sudden change, such as colors that switch at once
    const mismatched = picture.chunks.flatMap((chunk, index) =>
        chunk.type === alpha.chunks[index].type ? [] : [index],
    );
    if (mismatched.length > 0) throw new KeyFrameMismatch(mismatched);
    const frames: WebmFrame[] = picture.chunks.map((chunk, index) => {
        const alphaChunk = alpha.chunks[index];
        if (alphaChunk.timestamp !== chunk.timestamp) {
            throw new Error(`The alpha of frame ${index} doesn't match its picture's time`);
        }
        return {
            data: chunkBytes(chunk),
            alpha: chunkBytes(alphaChunk),
            keyFrame: chunk.type === "key",
            timestamp: chunk.timestamp,
        };
    });
    return writeWebm({ codec: WEBM_CODEC, width, height, frameDuration, frames });
}

/**
 * Encodes the animation with the picture's key frames where its alpha's are, as a player needs both at each key frame.
 * Where the encoders disagree, those frames are made key frames in both and the animation is encoded again.
 */
async function encodeAligned(
    drawer: FrameDrawer,
    frameCount: number,
    frameRate: number,
    bitrates: (typeof BITRATES)[number],
    signal: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
    const keyFrames = new Set([0]);
    for (let pass = 1; ; pass++) {
        try {
            return await encode(drawer, frameCount, frameRate, bitrates, keyFrames, signal);
        } catch (e) {
            if (!(e instanceof KeyFrameMismatch) || pass === MAX_KEY_FRAME_PASSES) throw e;
            for (const frame of e.frames) keyFrames.add(frame);
        }
    }
}

/** Whether the browser can encode VP9 at this size. */
async function canEncode(width: number, height: number): Promise<boolean> {
    if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return false;
    try {
        const { picture } = BITRATES[0];
        const support = await VideoEncoder.isConfigSupported({ codec: CODEC, width, height, bitrate: picture });
        return support.supported === true;
    } catch {
        return false;
    }
}

/** What a TGS file that can't be rendered is, as a sticker that can't be made. */
function tgsProblem(error: TgsProblem): StickerImageProblem {
    switch (error.reason) {
        case TgsError.TooBig:
            return new StickerImageProblem(StickerImageError.VideoTooBig);
        case TgsError.TooLong:
            return new StickerImageProblem(StickerImageError.VideoTooLong);
        default:
            return new StickerImageProblem(StickerImageError.Unconvertible);
    }
}

/**
 * How to convert a TGS file.
 */
export interface ConvertTgsOptions {
    /** Whether an animation smaller than 512px is drawn at 512px on its longest side, rather than at its own size. */
    upscale: boolean;
    /** Stops the conversion. */
    signal?: AbortSignal;
}

/**
 * Converts a Telegram animated sticker (TGS) to a WebM video with transparency: 512px on its longest side (or its own
 * size when smaller and not to be scaled up), {@link CONVERTED_FRAME_RATE} frames a second at most, as long as the
 * animation (3 seconds at most), at the best of a few qualities that keeps it within {@link TARGET_VIDEO_BYTES}, else
 * at the lowest. Conversions run one at a time, each for {@link CONVERSION_TIMEOUT_MS} at most.
 *
 * @throws StickerImageProblem when the file can't be rendered, the browser can't encode VP9, or the conversion fails or
 *     takes too long
 */
export function convertTgsToWebm(file: Blob, { upscale, signal }: ConvertTgsOptions): Promise<Blob> {
    return serially(async () => {
        signal?.throwIfAborted();
        let tgs: TgsAnimation;
        try {
            tgs = await readTgs(file);
        } catch (e) {
            if (e instanceof TgsProblem) throw tgsProblem(e);
            throw e;
        }
        const { width, height } = outputSize(tgs, upscale);
        if (!(await canEncode(width, height))) throw new StickerImageProblem(StickerImageError.NoEncoder);

        const timeout = AbortSignal.timeout(CONVERSION_TIMEOUT_MS);
        const stop = signal ? AbortSignal.any([signal, timeout]) : timeout;
        const frameRate = Math.min(CONVERTED_FRAME_RATE, tgs.frameRate);
        const frameCount = Math.max(1, Math.round(tgs.duration * frameRate));
        let drawer: FrameDrawer | undefined;
        try {
            drawer = new FrameDrawer(tgs, width, height);
            let webm: Uint8Array<ArrayBuffer> | undefined;
            for (const bitrates of BITRATES) {
                webm = await encodeAligned(drawer, frameCount, frameRate, bitrates, stop);
                if (webm.length <= TARGET_VIDEO_BYTES) break;
            }
            return new Blob([webm!], { type: "video/webm" });
        } catch (e) {
            if (signal?.aborted) throw signal.reason;
            if (e instanceof StickerImageProblem) throw e;
            logger.warn("Failed to convert an animated sticker", e);
            throw new StickerImageProblem(StickerImageError.Unconvertible);
        } finally {
            drawer?.destroy();
        }
    });
}
