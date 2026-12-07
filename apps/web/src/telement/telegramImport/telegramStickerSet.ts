/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    cleanTitle,
    type ParsedStickerZip,
    STICKER_KIND_TYPES,
    type TelegramStickerKind,
    type ZipSticker,
} from "../stickers/parseStickerZip";
import { sniffStickerType } from "../stickers/prepareStickerImage";
import { stickerEmojiList } from "../stickers/stickerEmoji";
import type { TelegramSetEntry } from "./TelegramImportState";

/** Telegram's stickers are 512 px on their longer side; a sticker without its size is taken as that. */
const STICKER_SIDE = 512;

function kindOf(mimetype: string): TelegramStickerKind | undefined {
    return (Object.keys(STICKER_KIND_TYPES) as TelegramStickerKind[]).find(
        (kind) => STICKER_KIND_TYPES[kind] === mimetype,
    );
}

/**
 * A sticker set of the user's Telegram account, with the files downloaded for it, as the bot's zip would give it, for
 * the same import ({@link importStickerSet}). Stickers that weren't downloaded, or whose file isn't what Telegram says,
 * are counted and left out.
 *
 * @param take - Takes a sticker's downloaded file, once, or null.
 * @returns the set, or null when none of its stickers can be read
 */
export async function telegramStickerSet(
    set: TelegramSetEntry,
    take: (id: string) => Promise<Blob | null>,
): Promise<ParsedStickerZip | null> {
    const stickers: ZipSticker[] = [];
    let skipped = 0;
    for (const sticker of set.stickers ?? []) {
        const kind = kindOf(sticker.mimetype);
        const file = kind ? await take(sticker.id) : null;
        const blob = kind && file ? new Blob([file], { type: STICKER_KIND_TYPES[kind] }) : null;
        if (!kind || !blob || (await sniffStickerType(blob)) !== STICKER_KIND_TYPES[kind]) {
            skipped++;
            continue;
        }
        stickers.push({
            blob,
            kind,
            emoji: stickerEmojiList(sticker.emoji),
            width: sticker.width ?? STICKER_SIDE,
            height: sticker.height ?? STICKER_SIDE,
        });
    }
    if (stickers.length === 0) return null;
    return {
        title: cleanTitle(set.title, set.shortName),
        name: set.shortName,
        stickerType: set.masks ? "mask" : "regular",
        stickers,
        skipped,
    };
}
