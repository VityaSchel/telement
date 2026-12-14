/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MatrixClient } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { _t } from "../../languageHandler";
import { addFavoriteSticker, isFavoriteSticker, removeFavoriteSticker, type StickerEntry } from "./stickerCollections";
import { showShortToast } from "../toast/showShortToast";

/**
 * Adds a sticker to the favorites, or removes it from them, and says so in a toast, as Telegram does: also when the
 * oldest favorite made room for it.
 */
export async function toggleFavoriteSticker(client: MatrixClient, sticker: StickerEntry): Promise<void> {
    try {
        if (isFavoriteSticker(client, sticker.url)) {
            await removeFavoriteSticker(client, sticker.url);
            showShortToast(_t("telement|stickers|favorite_removed"));
        } else {
            const replaced = await addFavoriteSticker(client, sticker);
            showShortToast(
                replaced ? _t("telement|stickers|favorite_added_replacing") : _t("telement|stickers|favorite_added"),
            );
        }
    } catch (e) {
        logger.error("Failed to change the favorite stickers", e);
        showShortToast(_t("telement|stickers|favorites_failed"));
    }
}
