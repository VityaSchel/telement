/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { blobIsAnimated } from "../../utils/Image";
import {
    isWebm,
    LARGE_VIDEO_BYTES,
    loadStickerVideo,
    MAX_VIDEO_BYTES,
    StickerVideoError,
    StickerVideoProblem,
} from "./loadStickerVideo";
import { fitWithin, STICKER_FILE_SIDE, stickerFileSize } from "./stickerSize";

/** The longest side an animated sticker may have, as browsers can't re-encode one to shrink it. */
export const MAX_ANIMATED_SIDE = 1024;

/** The most an animated sticker's file may take. */
export const MAX_ANIMATED_BYTES = 1024 * 1024;

/** Above this an animated sticker is worth a warning: Telegram's video stickers take 256 KB at most. */
export const LARGE_ANIMATED_BYTES = 512 * 1024;

/** The longest side of the still image kept of an animated sticker. */
export const STILL_SIDE = 256;

const WEBP = "image/webp";
const WEBP_QUALITY = 0.9;

/** A video sticker's type, Telegram's and Telement's: WebM, VP9 with transparency. */
export const WEBM = "video/webm";

/** Telegram's animated stickers: gzipped Lottie JSON, which Telement converts to WebM. */
export const TGS = "application/x-tgsticker";

/**
 * Why an image, a video or an animation can't become a sticker.
 */
export enum StickerImageError {
    /** Not a PNG, WebP or GIF image, a WebM video or a TGS animation. */
    UnsupportedType = "unsupported_type",
    /** The browser couldn't read it. */
    Undecodable = "undecodable",
    /** An animated image above {@link MAX_ANIMATED_BYTES}, or a file above the server's upload limit. */
    TooLarge = "too_large",
    /** An animated image above {@link MAX_ANIMATED_SIDE} on its longest side. */
    TooBig = "too_big",
    /** A video the browser couldn't play. */
    VideoUnreadable = "video_unreadable",
    /** A video above {@link MAX_VIDEO_BYTES}. */
    VideoTooLarge = "video_too_large",
    /** A video or animation above 512px on its longest side. */
    VideoTooBig = "video_too_big",
    /** A video or animation longer than 3 seconds. */
    VideoTooLong = "video_too_long",
    /** An animation that couldn't be converted: damaged, beyond what Telegram allows, or too slow to convert. */
    Unconvertible = "unconvertible",
    /** An animation in a browser that can't encode the video it would become. */
    NoEncoder = "no_encoder",
}

/**
 * An image that can't become a sticker, and why.
 */
export class StickerImageProblem extends Error {
    public constructor(public readonly reason: StickerImageError) {
        super(`The image can't become a sticker: ${reason}`);
        this.name = "StickerImageProblem";
    }
}

/**
 * An image made ready to upload as a sticker.
 */
export interface PreparedStickerImage {
    /**
     * What to upload: a still image re-encoded to 512px on its longest side (or kept at a smaller size), an animated
     * one as it was, or a WebM video as it was or as an animation was converted.
     */
    file: Blob;
    width: number;
    height: number;
    animated: boolean;
    /**
     * An animated or video sticker's first frame, for reduced motion, for the places a video can't show, and for
     * clients that don't animate.
     */
    still?: { file: Blob; width: number; height: number };
    /**
     * Whether an animated sticker is above {@link LARGE_ANIMATED_BYTES}, or a video one above Telegram's 256 KB: fine
     * to send, slow to load for others.
     */
    large: boolean;
}

/**
 * The file's type from its first bytes, whatever it claims: PNG (APNG too), GIF, WebP, WebM (any EBML file, told
 * apart later) or TGS (any gzip, told apart once ungzipped).
 */
export async function sniffStickerType(file: Blob): Promise<string | undefined> {
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const text = (start: number, end: number): string => String.fromCharCode(...head.slice(start, end));
    if (head[0] === 0x89 && text(1, 4) === "PNG") return "image/png";
    if (text(0, 6) === "GIF87a" || text(0, 6) === "GIF89a") return "image/gif";
    if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return WEBP;
    if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return WEBM;
    if (head[0] === 0x1f && head[1] === 0x8b) return TGS;
    return undefined;
}

/**
 * Whether an image has more than one frame. Chromium's decoder calls some still GIFs animated, so its frames are
 * counted; without a decoder (older Safari), Element's header checks decide.
 */
async function isAnimated(file: Blob): Promise<boolean> {
    if (typeof ImageDecoder !== "undefined") {
        try {
            const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type: file.type });
            try {
                await Promise.all([decoder.tracks.ready, decoder.completed]);
                return (decoder.tracks.selectedTrack?.frameCount ?? 1) > 1;
            } finally {
                decoder.close();
            }
        } catch {
            // Fall back to the header checks
        }
    }
    try {
        return (await blobIsAnimated(file)) === true;
    } catch {
        throw new StickerImageProblem(StickerImageError.Undecodable);
    }
}

async function decode(file: Blob): Promise<ImageBitmap> {
    try {
        return await createImageBitmap(file);
    } catch {
        throw new StickerImageProblem(StickerImageError.Undecodable);
    }
}

/**
 * Draws an image at a size and encodes it as WebP where the browser can (Chromium, so the desktop app), else as the
 * PNG the browser gives instead, as Safari does.
 */
async function encode(image: CanvasImageSource, width: number, height: number): Promise<Blob> {
    const canvas =
        typeof OffscreenCanvas === "undefined"
            ? Object.assign(document.createElement("canvas"), { width, height })
            : new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    if (!context) throw new StickerImageProblem(StickerImageError.Undecodable);
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, width, height);

    const blob =
        "convertToBlob" in canvas
            ? await canvas.convertToBlob({ type: WEBP, quality: WEBP_QUALITY })
            : await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, WEBP, WEBP_QUALITY));
    if (!blob) throw new StickerImageProblem(StickerImageError.Undecodable);
    return blob;
}

/**
 * How to make an image ready to become a sticker.
 */
export interface PrepareStickerImageOptions {
    /**
     * Whether a still image smaller than 512px is scaled up to it. Off for an imported set, whose small images, such as
     * a custom emoji set's 100px ones, were made at that size: they stay as they are rather than grow blurred and
     * heavier.
     * @default true
     */
    upscale?: boolean;
    /** Stops converting an animation. */
    signal?: AbortSignal;
}

/** What a video that can't become a sticker is, as a sticker that can't be made. */
function videoProblem(error: unknown): unknown {
    if (!(error instanceof StickerVideoProblem)) return error;
    switch (error.reason) {
        case StickerVideoError.TooBig:
            return new StickerImageProblem(StickerImageError.VideoTooBig);
        case StickerVideoError.TooLong:
            return new StickerImageProblem(StickerImageError.VideoTooLong);
        case StickerVideoError.Unreadable:
            return new StickerImageProblem(StickerImageError.VideoUnreadable);
    }
}

/**
 * Makes a WebM video ready to become a sticker, as it is, since it would only lose by being encoded again: it must be
 * a WebM within {@link MAX_VIDEO_BYTES}, play in the browser, and fit Telegram's rules, 512px on its longest side and
 * 3 seconds at most. Its first frame is kept as a still.
 */
async function prepareVideo(file: Blob): Promise<PreparedStickerImage> {
    if (file.size > MAX_VIDEO_BYTES) throw new StickerImageProblem(StickerImageError.VideoTooLarge);
    if (!(await isWebm(file))) throw new StickerImageProblem(StickerImageError.UnsupportedType);
    let video: Awaited<ReturnType<typeof loadStickerVideo>>;
    try {
        video = await loadStickerVideo(file, STILL_SIDE);
    } catch (e) {
        throw videoProblem(e);
    }
    const { still } = video;
    return {
        file,
        width: video.width,
        height: video.height,
        animated: true,
        still: { file: await encode(still, still.width, still.height), width: still.width, height: still.height },
        large: file.size > LARGE_VIDEO_BYTES,
    };
}

/**
 * Converts a TGS animation to WebM, loading the converter (and its Lottie player) only now.
 */
async function convertAnimation(file: Blob, upscale: boolean, signal?: AbortSignal): Promise<Blob> {
    const { convertTgsToWebm } = await import(/* webpackChunkName: "tgs-converter" */ "./convertTgs");
    return convertTgsToWebm(file, { upscale, signal });
}

/**
 * Makes an image, a video or an animation ready to become a sticker. A still image is scaled, up or down, to 512px on
 * its longest side, as the spec wants stickers of at least 512×512, and re-encoded, unless it already is a WebP of
 * that size; without upscaling, one smaller than that keeps its size, and a WebP then stays as it is. An animated one
 * stays as it is, since browsers can't encode animations, within {@link MAX_ANIMATED_SIDE} and
 * {@link MAX_ANIMATED_BYTES}, and its first frame is kept as a still. A WebM video stays as it is, within Telegram's
 * rules for video stickers, and a Telegram animation (TGS) is converted to one first, 512px on its longest side or,
 * without upscaling, at its own size when smaller; both keep their first frame as a still.
 *
 * @throws StickerImageProblem when the file can't become a sticker
 */
export async function prepareStickerImage(
    input: Blob,
    { upscale = true, signal }: PrepareStickerImageOptions = {},
): Promise<PreparedStickerImage> {
    const type = await sniffStickerType(input);
    if (!type) throw new StickerImageProblem(StickerImageError.UnsupportedType);
    const file = input.type === type ? input : new Blob([input], { type });
    if (type === WEBM) return prepareVideo(file);
    if (type === TGS) return prepareVideo(await convertAnimation(file, upscale, signal));

    if (await isAnimated(file)) {
        if (file.size > MAX_ANIMATED_BYTES) throw new StickerImageProblem(StickerImageError.TooLarge);
        const frame = await decode(file);
        try {
            const { width, height } = frame;
            if (Math.max(width, height) > MAX_ANIMATED_SIDE) throw new StickerImageProblem(StickerImageError.TooBig);
            const still = fitWithin(width, height, STILL_SIDE);
            return {
                file,
                width,
                height,
                animated: true,
                still: { file: await encode(frame, still.width, still.height), ...still },
                large: file.size > LARGE_ANIMATED_BYTES,
            };
        } finally {
            frame.close();
        }
    }

    const image = await decode(file);
    try {
        const { width, height } = upscale
            ? stickerFileSize(image.width, image.height)
            : fitWithin(image.width, image.height, STICKER_FILE_SIDE);
        if (type === WEBP && width === image.width && height === image.height) {
            return { file, width, height, animated: false, large: false };
        }
        return { file: await encode(image, width, height), width, height, animated: false, large: false };
    } finally {
        image.close();
    }
}

/** The longest side of a pack's icon: the Stickers tab shows icons at 26 to 36px, and the editor at 64. */
export const PACK_ICON_SIDE = 128;

/**
 * A pack's icon from a PNG, WebP or GIF image, a WebM video or a TGS animation (such as a Telegram set's): its first
 * frame, made no larger than {@link PACK_ICON_SIDE} on its longest side and re-encoded as WebP where the browser can
 * (else PNG), so that the icon stays small and still.
 *
 * @throws StickerImageProblem if the file isn't such an image or can't be read
 */
export async function preparePackIcon(input: Blob): Promise<Blob> {
    const type = await sniffStickerType(input);
    if (!type) throw new StickerImageProblem(StickerImageError.UnsupportedType);
    let file = input.type === type ? input : new Blob([input], { type });
    if (type === WEBM || type === TGS) {
        const { still } = await prepareStickerImage(file, { upscale: false });
        file = still!.file;
    }
    const image = await decode(file);
    try {
        const { width, height } = fitWithin(image.width, image.height, PACK_ICON_SIDE);
        return await encode(image, width, height);
    } finally {
        image.close();
    }
}
