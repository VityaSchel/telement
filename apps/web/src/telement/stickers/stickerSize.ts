/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/**
 * The longest side a sticker is shown at, in `info.w` and `info.h`.
 */
export const MAX_STICKER_DISPLAY_SIDE = 256;

/**
 * The size to show a sticker at, from its image's: half of it, as the spec wants a sticker's file twice its display
 * size, and at most {@link MAX_STICKER_DISPLAY_SIDE} on the longest side. Element then shows a 512px sticker at 256.
 */
export function stickerDisplaySize(width: number, height: number): { w: number; h: number } {
    const scale = Math.min(0.5, MAX_STICKER_DISPLAY_SIDE / Math.max(width, height));
    return { w: Math.max(1, Math.round(width * scale)), h: Math.max(1, Math.round(height * scale)) };
}

/**
 * The longest side of a still sticker's file: the spec wants stickers of at least 512×512, and Telegram's have one side
 * of exactly 512.
 */
export const STICKER_FILE_SIDE = 512;

/**
 * A still sticker's file size for an image of this size: scaled, up or down, so that its longest side is
 * {@link STICKER_FILE_SIDE}.
 */
export function stickerFileSize(width: number, height: number): { width: number; height: number } {
    const scale = STICKER_FILE_SIDE / Math.max(width, height);
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * An image's size fitted within `side` on its longest side, never larger than it is.
 */
export function fitWithin(width: number, height: number, side: number): { width: number; height: number } {
    const scale = Math.min(1, side / Math.max(width, height));
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * The box a sticker takes in the timeline, Telegram's: 208px on its longest side, whatever size its info gives, and at
 * least 40px on its shortest, where the sticker shows fitted without cropping.
 */
export const STICKER_TIMELINE_SIDE = 208;
const STICKER_TIMELINE_MIN_SIDE = 40;

/**
 * The size of a sticker's box in the timeline, for a sticker of this size (see {@link STICKER_TIMELINE_SIDE}).
 */
export function stickerTimelineSize(width: number, height: number): { w: number; h: number } {
    const scale = STICKER_TIMELINE_SIDE / Math.max(width, height, 1);
    return {
        w: Math.max(STICKER_TIMELINE_MIN_SIDE, Math.round(width * scale)),
        h: Math.max(STICKER_TIMELINE_MIN_SIDE, Math.round(height * scale)),
    };
}
