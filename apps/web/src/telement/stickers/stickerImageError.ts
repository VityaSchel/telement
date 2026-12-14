/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/**
 * Why an image, a video or an animation can't become a sticker.
 */
export enum StickerImageErrorReason {
    /** Not a PNG, WebP or GIF image, a WebM video or a TGS animation. */
    UnsupportedType = "unsupported_type",
    /** The browser couldn't read it. */
    Undecodable = "undecodable",
    /** An animated image above `MAX_ANIMATED_BYTES`, or a file above the server's upload limit. */
    TooLarge = "too_large",
    /** An animated image above `MAX_ANIMATED_SIDE` on its longest side. */
    TooBig = "too_big",
    /** A video the browser couldn't play, or that didn't load in time. */
    VideoUnreadable = "video_unreadable",
    /** A video above `MAX_VIDEO_BYTES`. */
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
export class StickerImageError extends Error {
    public constructor(public readonly reason: StickerImageErrorReason) {
        super(`The image can't become a sticker: ${reason}`);
        this.name = "StickerImageError";
    }
}
