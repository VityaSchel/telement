/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { StickerItem } from "./StickerImage";
import videoSticker from "../../../static/videoSticker.webm";
import videoStickerStill from "../../../static/videoStickerStill.webp";

/** An emoji drawn as an image, standing in for a sticker in stories and tests. */
export function emojiImage(emoji: string): string {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="86" font-size="84" text-anchor="middle">${emoji}</text></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Stickers drawing these emoji, each its own ID. */
export function emojiStickers(emoji: string[]): StickerItem[] {
    return emoji.map((glyph, index) => ({ id: `${index}-${glyph}`, src: emojiImage(glyph), label: glyph }));
}

/**
 * Telement's hand-made test animation (a ball bouncing over its shadow) as a video sticker, a transparent WebM as
 * Telement converts Telegram's animated stickers, with its first frame as its still.
 */
export function ballVideoSticker(id = "ball", label = "⚽"): StickerItem {
    return { id, src: videoSticker, stillSrc: videoStickerStill, video: true, label };
}
