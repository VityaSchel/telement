/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { _t } from "../../languageHandler";
import { showStickerToast } from "../stickers/stickerToast";
import { findSavedGifOfMessage, saveGifFromMessage } from "./gifLibrary";
import { type GifMedia, removeSavedGif } from "./savedGifs";

/**
 * Removes a GIF from the user's GIFs, as Remove from GIFs does in a chat GIF's message menu and the GIFs tab, and says
 * so in a toast.
 */
export async function unsaveGif(client: MatrixClient, gif: GifMedia): Promise<void> {
    try {
        await removeSavedGif(client, gif);
        showStickerToast(_t("telement|gifs|gif_removed"));
    } catch (e) {
        logger.error("Failed to remove a GIF from the user's GIFs", e);
        showStickerToast(_t("telement|gifs|remove_failed"));
    }
}

/**
 * Adds a GIF from a chat to the user's GIFs, or removes it from them, and says so in a toast, as Telegram does: also
 * when the oldest GIF made room for it.
 */
export async function toggleSavedGif(client: MatrixClient, event: MatrixEvent): Promise<void> {
    const saved = findSavedGifOfMessage(client, event);
    if (saved) {
        await unsaveGif(client, saved);
        return;
    }
    try {
        const replaced = await saveGifFromMessage(client, event);
        showStickerToast(replaced ? _t("telement|gifs|gif_saved_replacing") : _t("telement|gifs|gif_saved"));
    } catch (e) {
        logger.error("Failed to save a GIF to the user's GIFs", e);
        showStickerToast(_t("telement|gifs|save_failed"));
    }
}
