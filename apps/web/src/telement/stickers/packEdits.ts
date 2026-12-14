/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { isEqual, omit } from "lodash";
import type { ImageInfo } from "matrix-js-sdk/src/types";

import { IMAGE_ORDER_FIELD, type ImagePackContent, type ImagePackImage } from "./imagePackEvents";
import { parseImagePackContent } from "./parseImagePack";
import { withStickerEmoji } from "./stickerEmoji";
import { stickerShortcode } from "./ImagePackWriter";

/**
 * A sticker as the pack editor leaves it: one the pack had, by its shortcode, or a new one, uploaded.
 */
export interface EditedSticker {
    /** The sticker's shortcode in the pack; absent for a new sticker. */
    shortcode?: string;
    url: string;
    info: ImageInfo;
    emoji: string[];
}

/**
 * What the pack editor changed, against the pack as it opened. Saving applies it to the pack as it is by then, so
 * that another device's change made meanwhile is kept where the editor didn't touch the same thing.
 */
export interface PackEdits {
    /**
     * The pack as the editor opened it: its name, its icon, and each sticker's emoji by shortcode, which tells what the
     * editor removed or changed.
     */
    before: { name: string; avatarUrl?: string; emoji: Record<string, string[]> };
    name: string;
    avatarUrl?: string;
    /** The pack's stickers as the editor leaves them, in order. */
    stickers: EditedSticker[];
}

/**
 * Applies the pack editor's changes to a pack's newest content, as a three-way merge by shortcode where the editor wins
 * on what it changed: stickers it removed go, stickers whose emoji it changed get them (and come back if another device
 * removed them), new stickers are added under new shortcodes, and its order comes first, with stickers another device
 * added meanwhile after it. The name and icon change only if the editor changed them. Keys Telement doesn't know stay.
 */
export function applyPackEdits(content: ImagePackContent, edits: PackEdits): ImagePackContent {
    const images: Record<string, ImagePackImage> = { ...content.images };
    const kept = new Set(edits.stickers.flatMap((sticker) => (sticker.shortcode ? [sticker.shortcode] : [])));
    for (const shortcode of Object.keys(edits.before.emoji)) {
        if (!kept.has(shortcode)) delete images[shortcode];
    }

    const taken = new Set(Object.keys(images));
    const order: string[] = [];
    for (const sticker of edits.stickers) {
        const { shortcode } = sticker;
        if (shortcode === undefined) {
            const added = stickerShortcode(sticker.emoji, taken);
            taken.add(added);
            images[added] = withStickerEmoji({ url: sticker.url, info: sticker.info }, sticker.emoji);
            order.push(added);
            continue;
        }
        if (!isEqual(edits.before.emoji[shortcode], sticker.emoji)) {
            const current = images[shortcode] ?? { url: sticker.url, info: sticker.info };
            images[shortcode] = withStickerEmoji(current, sticker.emoji);
        }
        if (images[shortcode]) order.push(shortcode);
    }

    // Stickers the editor didn't know, added by another device meanwhile, follow its own in their order
    const known = new Set(order);
    const others = (parseImagePackContent({ ...content, images })?.images ?? [])
        .map((image) => image.shortcode)
        .filter((shortcode) => !known.has(shortcode));
    [...order, ...others].forEach((shortcode, index) => {
        images[shortcode] = { ...images[shortcode], [IMAGE_ORDER_FIELD]: index };
    });

    let pack = content.pack ?? {};
    if (edits.name !== edits.before.name) pack = { ...pack, display_name: edits.name };
    if (edits.avatarUrl !== edits.before.avatarUrl) {
        pack = edits.avatarUrl ? { ...pack, avatar_url: edits.avatarUrl } : omit(pack, "avatar_url");
    }
    return { ...content, images, pack };
}
