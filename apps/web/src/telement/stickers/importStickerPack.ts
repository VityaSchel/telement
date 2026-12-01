/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, safeGetRetryAfterMs, type UploadOpts } from "matrix-js-sdk/src/matrix";
import type { ImageInfo } from "matrix-js-sdk/src/types";
import { logger } from "matrix-js-sdk/src/logger";

import { type ImagePackMeta, PACK_IMPORT_FIELD } from "./imagePackEvents";
import { type ImagePack, ImagePackStore } from "./ImagePackStore";
import {
    MAX_PACK_CONTENT_BYTES,
    MAX_STICKERS_PER_PACK,
    newPackContent,
    type NewSticker,
    packContentSize,
    type PackLocation,
} from "./ImagePackWriter";
import type { ParsedStickerZip, SkippedStickers, ZipSticker } from "./parseStickerZip";
import { prepareStickerImage, StickerImageProblem } from "./prepareStickerImage";
import { stickerDisplaySize } from "./stickerSize";
import { uploadStickerImage } from "./uploadStickerImage";

/** What a pack imported from Telegram names as its source in {@link PACK_IMPORT_FIELD}. */
const TELEGRAM = "telegram";

/** How long to wait before the one retry of a failed upload, unless the server says how long. */
const RETRY_DELAY_MS = 2000;

/** The longest wait for a retry, whatever the server asks. */
const MAX_RETRY_DELAY_MS = 30_000;

/**
 * The length of the media IDs a set is split for, before its stickers are uploaded: Synapse's are 24 characters, and
 * some servers' longer.
 */
const EXPECTED_MEDIA_ID_LENGTH = 32;

/** The file size a set is split for, as its stickers' `info` will hold it: Telegram's files are 512 KB at most. */
const EXPECTED_FILE_SIZE = 1024 * 1024;

/**
 * A pack of an imported set, to review in the pack editor before saving (see `openImportEditor`): its name, its icon
 * and stickers, which the editor uploads as it opens, and what else its `pack` part keeps.
 */
export interface StickerPackDraft {
    name: string;
    /** The set's icon, on its first pack only, so that the others show their own first sticker. */
    icon?: Blob;
    stickers: ZipSticker[];
    /** Where the pack came from, as {@link PACK_IMPORT_FIELD}, so that importing the set again can be told. */
    meta: ImagePackMeta;
    /** The set's stickers left out of the import, on its first pack only, for the editor to name. */
    skipped?: SkippedStickers;
    /** The user's pack that saving writes over, keeping its place, for an update of a set imported before. */
    replaces?: PackLocation;
}

/**
 * The user's own packs imported from a Telegram set, found by the set's short name, compared without case as
 * Telegram compares it.
 */
export function findImportedPacks(client: MatrixClient, name: string): ImagePack[] {
    const wanted = name.toLowerCase();
    return ImagePackStore.of(client)
        .getOwnPacks()
        .filter((pack) => {
            const from = pack.content.pack?.[PACK_IMPORT_FIELD];
            return from?.source === TELEGRAM && typeof from.name === "string" && from.name.toLowerCase() === wanted;
        });
}

/**
 * A sticker as its pack will keep it once uploaded to `url`, with a size as long as expected, to tell how much room it
 * takes before it is uploaded.
 */
function expectedSticker(url: string, sticker: ZipSticker): NewSticker {
    const display = stickerDisplaySize(sticker.width, sticker.height);
    // As uploadStickerImage describes a still sticker, which is its own thumbnail
    const info: ImageInfo = {
        ...display,
        "mimetype": "image/webp",
        "size": EXPECTED_FILE_SIZE,
        "is_animated": false,
        "org.matrix.msc4230.is_animated": false,
        "thumbnail_url": url,
        "thumbnail_info": { ...display, mimetype: "image/webp", size: EXPECTED_FILE_SIZE },
    };
    return { url, info, emoji: sticker.emoji };
}

/**
 * Makes a Telegram set read from the bot's zip into the packs to review in the editor, without uploading or saving
 * anything. Its still stickers go in one pack named after the set when they fit, else in as many as they fill in
 * order, each up to {@link MAX_STICKERS_PER_PACK} stickers and {@link MAX_PACK_CONTENT_BYTES} once uploaded (as
 * expected, since nothing is uploaded yet), named "Title (1)", "Title (2)" and so on. Only the first keeps the set's
 * icon and says which stickers were left out. Each names the set as its source, so that importing it again can be
 * told.
 *
 * @param replacing - The packs an update of a set imported before writes over, in order: each of the set's packs
 *     replaces the one in its place, and those past them are created.
 */
export function planStickerPackImport(
    client: MatrixClient,
    parsed: ParsedStickerZip,
    replacing: PackLocation[] = [],
): StickerPackDraft[] {
    const meta: ImagePackMeta = { [PACK_IMPORT_FIELD]: { source: TELEGRAM, name: parsed.name } };
    // An upload's URL as long as one is expected to be, on the user's server
    const url = `mxc://${client.getDomain() ?? ""}/${"x".repeat(EXPECTED_MEDIA_ID_LENGTH)}`;
    const fits = (name: string, stickers: ZipSticker[]): boolean =>
        stickers.length <= MAX_STICKERS_PER_PACK &&
        packContentSize(
            newPackContent({
                name,
                avatarUrl: parsed.icon && url,
                stickers: stickers.map((sticker) => expectedSticker(url, sticker)),
                meta,
            }),
        ) <= MAX_PACK_CONTENT_BYTES;

    let parts: ZipSticker[][] = [parsed.stickers];
    if (!fits(parsed.title, parsed.stickers)) {
        parts = [[]];
        for (const sticker of parsed.stickers) {
            const part = parts[parts.length - 1];
            if (part.length > 0 && !fits(`${parsed.title} (${parts.length})`, [...part, sticker]))
                parts.push([sticker]);
            else part.push(sticker);
        }
    }
    return parts.map((stickers, index) => ({
        name: parts.length > 1 ? `${parsed.title} (${index + 1})` : parsed.title,
        icon: index === 0 ? parsed.icon : undefined,
        stickers,
        meta,
        skipped: index === 0 ? parsed.skipped : undefined,
        replaces: replacing[index],
    }));
}

/**
 * Waits, or stops waiting as soon as the signal fires.
 */
function delay(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        const onAbort = (): void => {
            clearTimeout(timer);
            reject(signal.reason);
        };
        const timer = setTimeout(() => {
            signal.removeEventListener("abort", onAbort);
            resolve();
        }, ms);
        signal.addEventListener("abort", onAbort, { once: true });
    });
}

/**
 * Makes an imported sticker ready and uploads it, as the editor does with an image added (`prepareStickerImage`, then
 * `uploadStickerImage`), but keeps it at its own size when smaller than 512px, as a custom emoji set's 100px images
 * are made, and, as an import uploads many stickers, tries a failed upload once more, after the time a rate-limiting
 * server asks for.
 *
 * @throws StickerImageProblem when its image can't become a sticker
 * @throws the upload's error when it fails twice, or the signal's reason once it fires
 */
export async function uploadImportedSticker(
    client: MatrixClient,
    file: Blob,
    { abortController, progressHandler }: Pick<UploadOpts, "progressHandler"> & { abortController: AbortController },
): Promise<{ url: string; info: ImageInfo }> {
    const prepared = await prepareStickerImage(file, { upscale: false });
    const upload = (): ReturnType<typeof uploadStickerImage> =>
        uploadStickerImage(client, prepared, { abortController, progressHandler });
    return upload().catch(async (e) => {
        if (abortController.signal.aborted || e instanceof StickerImageProblem) throw e;
        logger.warn("Failed to upload an imported sticker, trying again", e);
        await delay(Math.min(safeGetRetryAfterMs(e, RETRY_DELAY_MS), MAX_RETRY_DELAY_MS), abortController.signal);
        return upload();
    });
}
