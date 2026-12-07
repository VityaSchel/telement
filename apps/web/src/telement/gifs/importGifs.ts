/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MatrixClient } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { _t } from "../../languageHandler";
import PlatformPeg from "../../PlatformPeg";
import type { CompressedMedia } from "../../BasePlatform";
import { decodeMp4Frames } from "./decodeMp4Frames";
import { addSavedGifs, type SavedGif, savedGifSources } from "./savedGifs";

/** The body of an imported GIF, as of one sent from the GIFs tab. */
const GIF_BODY = "GIF";

/** A saved GIF of the user's Telegram account, as the desktop app's Telegram session lists it. */
export interface TelegramGif {
    /** Telegram's ID of the document. */
    id: string;
    /** `video/mp4`, as Telegram keeps GIFs, or `image/gif` for some old ones. */
    mimetype: string;
    width?: number;
    height?: number;
}

/** How an import of GIFs went. */
export interface GifImportResult {
    added: number;
    failed: number;
    /** GIFs imported before, left out. */
    repeated: number;
}

/** What tells a GIF imported from Telegram on a later import: `telegram:` and the document's ID. */
export function telegramGifSource(id: string): string {
    return `telegram:${id}`;
}

/**
 * A GIF of Telegram's file, made by the desktop app's media helper: of an MP4's frames, which the browser decodes, or
 * the GIF re-encoded, kept as it was when that isn't smaller.
 */
async function makeGif(file: Blob, gif: TelegramGif): Promise<{ blob: Blob; width: number; height: number } | null> {
    const platform = PlatformPeg.get();
    if (!platform) return null;
    let made: CompressedMedia | null;
    if (gif.mimetype === "image/gif") {
        made = await platform.compressMedia("gif", file);
        if (!made || made.data.byteLength >= file.size) {
            if (!gif.width || !gif.height) return null;
            return { blob: new Blob([file], { type: "image/gif" }), width: gif.width, height: gif.height };
        }
    } else {
        const { width, height, frames } = await decodeMp4Frames(file);
        made = await platform.makeGifFromFrames(width, height, frames);
    }
    if (!made || made.mimetype !== "image/gif") return null;
    return { blob: new Blob([made.data], { type: "image/gif" }), width: made.width, height: made.height };
}

/** The GIF made and uploaded for the user's GIFs, unencrypted as the list is account data. */
async function importGif(client: MatrixClient, file: Blob, gif: TelegramGif): Promise<SavedGif | null> {
    const made = await makeGif(file, gif);
    if (!made) return null;
    const { content_uri: url } = await client.uploadContent(made.blob, { type: "image/gif", includeFilename: false });
    return {
        url,
        body: GIF_BODY,
        info: { mimetype: "image/gif", w: made.width, h: made.height, size: made.blob.size },
        source: telegramGifSource(gif.id),
    };
}

/**
 * Imports saved GIFs of the user's Telegram account into their GIFs. Telegram keeps GIFs as MP4s, which the browser
 * decodes and the desktop app's media helper makes GIFs of. GIFs imported before are skipped; the others are taken
 * from the session, made and uploaded one at a time, and join the user's GIFs first, in Telegram's order, in one write.
 * A GIF that fails is counted and left out.
 *
 * @param take - Takes the file Telegram has for a GIF, once, or null when it couldn't be downloaded.
 * @param onProgress - Told after each GIF.
 * @throws when the user's GIFs can't be written
 */
export async function importTelegramGifs(
    client: MatrixClient,
    gifs: TelegramGif[],
    take: (id: string) => Promise<Blob | null>,
    onProgress?: (done: number, total: number) => void,
): Promise<GifImportResult> {
    const known = savedGifSources(client);
    const added: SavedGif[] = [];
    const result: GifImportResult = { added: 0, failed: 0, repeated: 0 };
    for (const [index, gif] of gifs.entries()) {
        try {
            const source = telegramGifSource(gif.id);
            if (known.has(source)) {
                result.repeated++;
                continue;
            }
            known.add(source);
            const file = await take(gif.id);
            const saved = file ? await importGif(client, file, gif) : null;
            if (saved) added.push(saved);
            else result.failed++;
        } catch (e) {
            logger.warn("Couldn't import a GIF from Telegram", e);
            result.failed++;
        } finally {
            onProgress?.(index + 1, gifs.length);
        }
    }
    await addSavedGifs(client, added);
    result.added = added.length;
    return result;
}

/** The toast that says how an import of GIFs went. */
export function gifImportResultText({ added, failed, repeated }: GifImportResult): string {
    if (added === 0 && failed === 0 && repeated > 0) return _t("telement|gifs|import_already");
    if (added === 0) return _t("telement|gifs|import_none");
    const done = _t("telement|gifs|import_done", { count: added });
    return failed > 0 ? `${done} ${_t("telement|gifs|import_some_failed", { count: failed })}` : done;
}
