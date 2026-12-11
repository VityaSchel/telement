/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { isEqual } from "lodash";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { findImportedPacks, uploadImportedSticker } from "../stickers/importStickerPack";
import {
    favoriteStickerOrigins,
    importFavoriteStickers,
    stickerEntry,
    type StickerEntry,
} from "../stickers/stickerCollections";
import { stickerEmojiList, withStickerEmoji } from "../stickers/stickerEmoji";
import type { FavoriteImportResult, TelegramFileEntry, TelegramLibrary, TelegramSetEntry } from "./TelegramImportState";
import { telegramSticker } from "./telegramStickerSet";

/** What tells a favorite imported from Telegram on a later import: `telegram:` and the document's ID. */
export function telegramFavoriteOrigin(id: string): string {
    return `telegram:${id}`;
}

/** The account's favorites that the user's own don't have from an import before. */
export function newTelegramFavorites(client: MatrixClient, library: TelegramLibrary): TelegramFileEntry[] {
    const known = favoriteStickerOrigins(client);
    return library.favorites.filter(({ id }) => !known.has(telegramFavoriteOrigin(id)));
}

/**
 * The sticker that one of a Telegram set became when the set was imported before. Packs don't record Telegram's
 * documents, so it is told by its place, and only while the packs still have as many stickers as the set with the same
 * emoji in the same order, which a pack or a set changed since doesn't.
 */
function stickerImportedBefore(client: MatrixClient, set: TelegramSetEntry, id: string): StickerEntry | undefined {
    const stickers = set.stickers ?? [];
    const saved = (findImportedPacks(client, set.shortName)[0]?.packs ?? []).flatMap((pack) =>
        pack.stickers.map((image) => ({ image, pack })),
    );
    const unchanged = isEqual(
        saved.map(({ image }) => image.emoji),
        stickers.map(({ emoji }) => stickerEmojiList(emoji)),
    );
    const found = unchanged ? saved[stickers.findIndex((sticker) => sticker.id === id)] : undefined;
    return found && stickerEntry(found.image, found.pack);
}

/** Where each favorite's sticker comes from, decided before anything is downloaded. */
export interface TelegramFavoritesPlan {
    /** The favorites to import, the newest first. */
    favorites: TelegramFileEntry[];
    /** Those whose set was imported before, with the stickers they became, by ID. */
    imported: Map<string, StickerEntry>;
    /** Those of no imported set, which are uploaded on their own. */
    single: TelegramFileEntry[];
}

/**
 * Plans the import of the account's favorites: one of a set that is imported now or was before becomes a favorite of
 * that pack's sticker, so that it leads to its pack and isn't uploaded twice; any other is a sticker on its own.
 *
 * @param sets - The sets that are imported now.
 */
export function planTelegramFavorites(
    client: MatrixClient,
    library: TelegramLibrary,
    sets: TelegramSetEntry[],
): TelegramFavoritesPlan {
    const favorites = newTelegramFavorites(client, library);
    const has = (set: TelegramSetEntry, id: string): boolean => !!set.stickers?.some((sticker) => sticker.id === id);
    const imported = new Map<string, StickerEntry>();
    const single: TelegramFileEntry[] = [];
    for (const favorite of favorites) {
        if (sets.some((set) => has(set, favorite.id))) continue;
        const set = library.stickerSets.find((candidate) => has(candidate, favorite.id));
        const entry = set?.shortName ? stickerImportedBefore(client, set, favorite.id) : undefined;
        if (entry) imported.set(favorite.id, entry);
        else single.push(favorite);
    }
    return { favorites, imported, single };
}

/**
 * Imports the account's favorites as planned, after the sets they may be part of.
 *
 * @param saved - The stickers of the sets just imported, by Telegram's ID of their document.
 * @param take - Takes a favorite's downloaded file, once, or null.
 * @param onSingle - Called as each sticker of its own is done, uploaded or not.
 */
export async function importTelegramFavorites(
    client: MatrixClient,
    plan: TelegramFavoritesPlan,
    saved: ReadonlyMap<string, StickerEntry>,
    take: (id: string) => Promise<Blob | null>,
    onSingle?: () => void,
): Promise<FavoriteImportResult> {
    const found = new Map([...saved, ...plan.imported]);
    for (const favorite of plan.single) {
        try {
            const sticker = await telegramSticker(favorite, take);
            if (sticker) {
                const { url, info } = await uploadImportedSticker(client, sticker.blob, {
                    abortController: new AbortController(),
                });
                const image = withStickerEmoji<{ url: string; info: typeof info; body?: string }>(
                    { url, info },
                    sticker.emoji,
                );
                found.set(favorite.id, { ...image, body: image.body ?? "" });
            }
        } catch (e) {
            logger.warn("Failed to upload a favorite sticker from Telegram", e);
        }
        onSingle?.();
    }

    const entries = plan.favorites.flatMap(({ id }) => {
        const entry = found.get(id);
        return entry ? [{ ...entry, origin: telegramFavoriteOrigin(id) }] : [];
    });
    const failed = plan.favorites.length - entries.length;
    if (entries.length === 0) return { added: 0, failed, leftOut: 0 };
    try {
        return { ...(await importFavoriteStickers(client, entries)), failed };
    } catch (e) {
        logger.error("Failed to save the favorite stickers from Telegram", e);
        return { added: 0, failed: plan.favorites.length, leftOut: 0 };
    }
}
