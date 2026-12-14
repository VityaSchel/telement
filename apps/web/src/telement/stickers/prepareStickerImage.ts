/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { blobIsAnimated } from "../../utils/Image";
import { isWebm, loadStickerVideo, MAX_VIDEO_BYTES } from "./loadStickerVideo";
import { StickerImageErrorReason, StickerImageError } from "./stickerImageError";
import { stickerFileSize } from "./stickerSize";
import { fitWithin } from "../media/fitWithin";

/** The longest side an animated sticker may have, as browsers can't re-encode one to shrink it. */
export const MAX_ANIMATED_SIDE = 1024;

/** The most an animated sticker's file may take. */
export const MAX_ANIMATED_BYTES = 1024 * 1024;

/** The longest side of the still image kept of an animated sticker. */
export const STILL_SIDE = 256;

const WEBP = "image/webp";
const WEBP_QUALITY = 0.9;

/** A video sticker's type, Telegram's and Telement's: WebM, VP9 with transparency. */
export const WEBM = "video/webm";

/** Telegram's animated stickers: gzipped Lottie JSON, which Telement converts to WebM. */
export const TGS = "application/x-tgsticker";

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
        throw new StickerImageError(StickerImageErrorReason.Undecodable);
    }
}

async function decode(file: Blob): Promise<ImageBitmap> {
    try {
        return await createImageBitmap(file);
    } catch {
        throw new StickerImageError(StickerImageErrorReason.Undecodable);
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
    if (!context) throw new StickerImageError(StickerImageErrorReason.Undecodable);
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, width, height);

    const blob =
        "convertToBlob" in canvas
            ? await canvas.convertToBlob({ type: WEBP, quality: WEBP_QUALITY })
            : await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, WEBP, WEBP_QUALITY));
    if (!blob) throw new StickerImageError(StickerImageErrorReason.Undecodable);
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

/**
 * Makes a WebM video ready to become a sticker, as it is, since it would only lose by being encoded again: it must be
 * a WebM within {@link MAX_VIDEO_BYTES}, play in the browser, and fit Telegram's rules, 512px on its longest side and
 * 3 seconds at most. Its first frame is kept as a still.
 */
async function prepareVideo(file: Blob): Promise<PreparedStickerImage> {
    if (file.size > MAX_VIDEO_BYTES) throw new StickerImageError(StickerImageErrorReason.VideoTooLarge);
    if (!(await isWebm(file))) throw new StickerImageError(StickerImageErrorReason.UnsupportedType);
    const video = await loadStickerVideo(file, STILL_SIDE);
    const { still } = video;
    return {
        file,
        width: video.width,
        height: video.height,
        animated: true,
        still: { file: await encode(still, still.width, still.height), width: still.width, height: still.height },
    };
}

/**
 * The file's type from its first bytes (see {@link sniffStickerType}), and the file with that type.
 *
 * @throws StickerImageError when the type isn't one a sticker may have
 */
async function typedFile(input: Blob): Promise<{ type: string; file: Blob }> {
    const type = await sniffStickerType(input);
    if (!type) throw new StickerImageError(StickerImageErrorReason.UnsupportedType);
    return { type, file: input.type === type ? input : new Blob([input], { type }) };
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
 * @throws StickerImageError when the file can't become a sticker
 */
export async function prepareStickerImage(
    input: Blob,
    { upscale = true, signal }: PrepareStickerImageOptions = {},
): Promise<PreparedStickerImage> {
    const { type, file } = await typedFile(input);
    if (type === WEBM) return prepareVideo(file);
    if (type === TGS) return prepareVideo(await convertAnimation(file, upscale, signal));

    if (await isAnimated(file)) {
        if (file.size > MAX_ANIMATED_BYTES) throw new StickerImageError(StickerImageErrorReason.TooLarge);
        const frame = await decode(file);
        try {
            const { width, height } = frame;
            if (Math.max(width, height) > MAX_ANIMATED_SIDE)
                throw new StickerImageError(StickerImageErrorReason.TooBig);
            const still = fitWithin(width, height, STILL_SIDE);
            return {
                file,
                width,
                height,
                animated: true,
                still: { file: await encode(frame, still.width, still.height), ...still },
            };
        } finally {
            frame.close();
        }
    }

    const image = await decode(file);
    try {
        const { width, height } = stickerFileSize(image.width, image.height, upscale);
        if (type === WEBP && width === image.width && height === image.height) {
            return { file, width, height, animated: false };
        }
        return { file: await encode(image, width, height), width, height, animated: false };
    } finally {
        image.close();
    }
}

/** The longest side of a pack's icon: the Stickers tab shows icons at 26 to 36px, and the editor at 64. */
const PACK_ICON_SIDE = 128;

/**
 * A pack's icon from a PNG, WebP or GIF image, a WebM video or a TGS animation (such as a Telegram set's): its first
 * frame, made no larger than {@link PACK_ICON_SIDE} on its longest side and re-encoded as WebP where the browser can
 * (else PNG), so that the icon stays small and still.
 *
 * @throws StickerImageError if the file isn't such an image or can't be read
 */
export async function preparePackIcon(input: Blob): Promise<Blob> {
    const typed = await typedFile(input);
    let file = typed.file;
    if (typed.type === WEBM || typed.type === TGS) {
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
