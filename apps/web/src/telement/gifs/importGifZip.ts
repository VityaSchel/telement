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
import { StickerZipError, StickerZipProblem } from "../stickers/parseStickerZip";
import { showStickerToast } from "../stickers/stickerToast";
import { decodeMp4Frames } from "./decodeMp4Frames";
import { showProgressToast } from "./gifImportToast";
import { type ParsedGifZip, parseGifZip, type ZipGif } from "./parseGifZip";
import { addSavedGifs, type SavedGif, savedGifSources } from "./savedGifs";

/** The body of an imported GIF, as of one sent from the GIFs tab. */
const GIF_BODY = "GIF";

/** What the user is told about a zip of GIFs that can't be imported. */
function problemText(error: unknown): string {
    if (!(error instanceof StickerZipProblem)) return _t("telement|gifs|import_failed");
    switch (error.reason) {
        case StickerZipError.TooLarge:
            return _t("telement|gifs|import_too_large");
        case StickerZipError.Empty:
            return _t("telement|gifs|import_unreadable");
        default:
            return _t("telement|gifs|import_damaged");
    }
}

/** `sha256:` and the hash of a file, which tells a GIF imported before. */
async function sourceOf(blob: Blob): Promise<string> {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
    return `sha256:${Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * A GIF of Telegram's file, made by the desktop app's media helper: of an MP4's frames, which the browser decodes, or
 * the GIF re-encoded, kept as it was when that isn't smaller.
 */
async function makeGif(gif: ZipGif): Promise<{ blob: Blob; width: number; height: number } | null> {
    const platform = PlatformPeg.get();
    if (!platform) return null;
    let made: CompressedMedia | null;
    if (gif.kind === "mp4") {
        const { width, height, frames } = await decodeMp4Frames(gif.blob);
        made = await platform.makeGifFromFrames(width, height, frames);
    } else {
        made = await platform.compressMedia("gif", gif.blob);
        if (!made || made.data.byteLength >= gif.blob.size) {
            return { blob: gif.blob, width: gif.width, height: gif.height };
        }
    }
    if (!made || made.mimetype !== "image/gif") return null;
    return { blob: new Blob([made.data], { type: "image/gif" }), width: made.width, height: made.height };
}

/** The GIF made and uploaded for the user's GIFs, unencrypted as the list is account data. */
async function importGif(client: MatrixClient, gif: ZipGif, source: string): Promise<SavedGif | null> {
    const made = await makeGif(gif);
    if (!made) return null;
    const { content_uri: url } = await client.uploadContent(made.blob, { type: "image/gif", includeFilename: false });
    return {
        url,
        body: GIF_BODY,
        info: { mimetype: "image/gif", w: made.width, h: made.height, size: made.blob.size },
        source,
    };
}

/** The toast that says how an import went. */
function resultText(added: number, failed: number, repeated: number): string {
    if (added === 0 && failed === 0 && repeated > 0) return _t("telement|gifs|import_already");
    if (added === 0) return _t("telement|gifs|import_none");
    const done = _t("telement|gifs|import_done", { count: added });
    return failed > 0 ? `${done} ${_t("telement|gifs|import_some_failed", { count: failed })}` : done;
}

/**
 * Imports the GIFs of the zip the telegram-stickers-zip bot sends for forwarded GIFs into the user's GIFs, from the
 * Import from Telegram row of Settings › Stickers. Telegram keeps GIFs as MP4s, which the browser decodes and the
 * desktop app's media helper makes GIFs of, so the import needs the desktop app. GIFs imported before, by the hash of
 * Telegram's file, are skipped; the others are made and uploaded one at a time, with a toast counting them, and join
 * the user's GIFs first, in the zip's order, in one write. A GIF that fails is counted and left out.
 */
export async function importGifZip(client: MatrixClient, file: Blob): Promise<void> {
    if (!(await PlatformPeg.get()?.canMakeGifs())) {
        showStickerToast(_t("telement|gifs|import_needs_desktop"));
        return;
    }
    let parsed: ParsedGifZip;
    try {
        parsed = await parseGifZip(file);
    } catch (e) {
        logger.warn("Can't import a zip of GIFs", e);
        showStickerToast(problemText(e));
        return;
    }

    const known = savedGifSources(client);
    const added: SavedGif[] = [];
    let failed = parsed.skipped;
    let repeated = 0;
    const total = parsed.gifs.length;
    const toast = showProgressToast(_t("telement|gifs|import_progress", { done: 0, count: total }));
    try {
        for (const [index, gif] of parsed.gifs.entries()) {
            toast.update(_t("telement|gifs|import_progress", { done: index + 1, count: total }));
            try {
                const source = await sourceOf(gif.blob);
                if (known.has(source)) {
                    repeated++;
                    continue;
                }
                known.add(source);
                const saved = await importGif(client, gif, source);
                if (saved) added.push(saved);
                else failed++;
            } catch (e) {
                logger.warn("Couldn't import a GIF from Telegram", e);
                failed++;
            }
        }
        await addSavedGifs(client, added);
    } catch (e) {
        logger.warn("Couldn't save the imported GIFs", e);
        toast.close();
        showStickerToast(_t("telement|gifs|import_failed"));
        return;
    }
    toast.close();
    showStickerToast(resultText(added.length, failed, repeated));
}
