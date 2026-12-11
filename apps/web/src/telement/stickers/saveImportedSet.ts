/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MatrixClient } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { planStickerPackImport, uploadImportedSticker } from "./importStickerPack";
import { ImagePackWriter, type NewSticker } from "./ImagePackWriter";
import { parseImagePackContent } from "./parseImagePack";
import type { ParsedStickerZip, ZipSticker } from "./parseStickerZip";
import { preparePackIcon } from "./prepareStickerImage";
import { stickerEntry, type StickerEntry } from "./stickerCollections";

/** Stickers made ready and uploaded at once, as the pack editor's queue does. */
const UPLOADS_AT_ONCE = 4;

/** How saving a set without review went. */
export interface SavedSet {
    /** Whether each of its packs was saved. */
    saved: boolean;
    /** Its stickers that couldn't be made ready or uploaded, and those the set's reading left out. */
    failed: number;
    /** Its saved stickers as kept on their own, such as to make them favorites, by Telegram's ID of their document. */
    stickers: Map<string, StickerEntry>;
}

/**
 * Calls `run` on each item, `limit` at a time, in no particular order.
 */
async function eachAtOnce<T>(items: T[], limit: number, run: (item: T) => Promise<void>): Promise<void> {
    let next = 0;
    const worker = async (): Promise<void> => {
        while (next < items.length) await run(items[next++]);
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/**
 * Saves a Telegram set as new packs of the user's own at once, without the pack editor's review: each pack of the set
 * (see `planStickerPackImport`) gets its stickers made ready and uploaded as the editor would, then is written. A
 * sticker that fails is left out; a pack none of whose stickers could be uploaded isn't written. The account import
 * uses it, as the sets there are the user's own Telegram sets; a zip's set is reviewed in the editor.
 *
 * @param onSticker - Called as each sticker is done, uploaded or not.
 */
export async function saveImportedSet(
    client: MatrixClient,
    parsed: ParsedStickerZip,
    onSticker?: () => void,
): Promise<SavedSet> {
    const writer = ImagePackWriter.of(client);
    let saved = true;
    let failed = parsed.skipped;
    const entries = new Map<string, StickerEntry>();
    for (const draft of planStickerPackImport(client, parsed)) {
        const uploaded = new Map<ZipSticker, NewSticker>();
        const avatar = draft.icon ? uploadIcon(client, draft.icon) : Promise.resolve(undefined);
        await eachAtOnce(draft.stickers, UPLOADS_AT_ONCE, async (sticker) => {
            try {
                const { url, info } = await uploadImportedSticker(client, sticker.blob, {
                    abortController: new AbortController(),
                });
                uploaded.set(sticker, { url, info, emoji: sticker.emoji });
            } catch (e) {
                logger.warn("Failed to upload a sticker of an imported set", e);
                failed++;
            }
            onSticker?.();
        });
        // In the set's order, whichever finished first
        const stickers = draft.stickers.flatMap((sticker) => uploaded.get(sticker) ?? []);
        if (stickers.length === 0) {
            saved = false;
            continue;
        }
        try {
            const pack = await writer.createPack({
                name: draft.name,
                avatarUrl: await avatar,
                stickers,
                meta: draft.meta,
            });
            const images = new Map(parseImagePackContent(pack.content)?.images.map((image) => [image.url, image]));
            for (const [{ documentId }, { url }] of uploaded) {
                const image = images.get(url);
                if (documentId && image) entries.set(documentId, stickerEntry(image, pack));
            }
        } catch (e) {
            logger.error("Failed to save a pack of an imported set", e);
            saved = false;
        }
    }
    return { saved, failed, stickers: entries };
}

/** Uploads a set's icon for its first pack, which goes without one when it fails, showing its first sticker. */
async function uploadIcon(client: MatrixClient, file: Blob): Promise<string | undefined> {
    try {
        const icon = await preparePackIcon(file);
        const { content_uri: url } = await client.uploadContent(icon, { type: icon.type, includeFilename: false });
        return url;
    } catch (e) {
        logger.warn("Failed to upload the icon of an imported set", e);
        return undefined;
    }
}
