/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    encodeUnpaddedBase64Url,
    type MatrixClient,
    safeGetRetryAfterMs,
    type UploadOpts,
} from "matrix-js-sdk/src/matrix";
import type { ImageInfo } from "matrix-js-sdk/src/types";
import { logger } from "matrix-js-sdk/src/logger";

import { type ImagePackMeta, PACK_IMPORT_FIELD, type PackImportReference } from "./imagePackEvents";
import { type ImagePack, ImagePackStore } from "./ImagePackStore";
import {
    ImagePackWriter,
    MAX_PACK_CONTENT_BYTES,
    MAX_STICKERS_PER_PACK,
    newPackContent,
    type NewSticker,
    packContentSize,
    type PackLocation,
} from "./ImagePackWriter";
import type { ParsedStickerZip, ZipSticker } from "./parseStickerZip";
import { type PreparedStickerImage, prepareStickerImage } from "./prepareStickerImage";
import { StickerImageError } from "./stickerImageError";
import { stickerDisplaySize } from "./stickerSize";
import { uploadStickerImage } from "./uploadStickerImage";
import { animatedFlags } from "../media/animatedFlags";

/** What a pack imported from Telegram names as its source in {@link PACK_IMPORT_FIELD}. */
const TELEGRAM = "telegram";

/** How many random bytes an import's ID has. */
const IMPORT_ID_BYTES = 16;

/** How long to wait before the one retry of a failed upload, unless the server says how long. */
const RETRY_DELAY_MS = 2000;

/** The longest wait for a retry, whatever the server asks. */
const MAX_RETRY_DELAY_MS = 30_000;

/** How many stickers an import uploads at once, so that a whole set doesn't hit the server's rate limit. */
export const IMPORT_UPLOADS_AT_ONCE = 3;

/**
 * The length of the media IDs a set is split for, before its stickers are uploaded: Synapse's are 24 characters, and
 * some servers' longer.
 */
const EXPECTED_MEDIA_ID_LENGTH = 32;

/**
 * The file size a set is split for, as its stickers' `info` will hold it: seven digits, more than any sticker takes
 * (Telegram's files are 512 KB at most).
 */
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
    /** How many of the set's stickers couldn't be read from the zip, on its first pack only, for the editor to say. */
    skipped?: number;
    /** The user's pack that saving writes over, keeping its place, for an update of a set imported before. */
    replaces?: PackLocation;
}

/**
 * The packs one import of a Telegram set made, its parts when the set was split, which an update of the set writes
 * over.
 */
export interface ImportedPackGroup {
    /**
     * The import's ID, which only its own packs carry; absent for a pack recorded before imports had one, which makes a
     * group of its own.
     */
    id?: string;
    /** Its packs, in the order of their parts. */
    packs: ImagePack[];
}

/** A new import's ID: random bytes as unpadded base64url. */
function newImportId(): string {
    return encodeUnpaddedBase64Url(crypto.getRandomValues(new Uint8Array(IMPORT_ID_BYTES)));
}

/** What a pack records of the Telegram set it was imported from, for one that was. */
function telegramImportOf(pack: ImagePack): PackImportReference | undefined {
    const from = pack.content.pack?.[PACK_IMPORT_FIELD];
    return from?.source === TELEGRAM && typeof from.name === "string" ? from : undefined;
}

/** The ID of the import that made a pack, for one whose record has it. */
function importIdOf(pack: ImagePack): string | undefined {
    const id = telegramImportOf(pack)?.import;
    return typeof id === "string" && id !== "" ? id : undefined;
}

/** A pack's part in its import, from 1; a pack without a valid one goes after those with one. */
function partOf(pack: ImagePack): number {
    const part = telegramImportOf(pack)?.part;
    return typeof part === "number" && Number.isInteger(part) && part > 0 ? part : Infinity;
}

/** In the order of their parts, else of their names, so that "Title (2)" comes after "Title (1)". */
function compareParts(a: ImagePack, b: ImagePack): number {
    return partOf(a) - partOf(b) || (a.name ?? "").localeCompare(b.name ?? "", undefined, { numeric: true });
}

/**
 * When a group's packs were last written, by the newest `origin_server_ts` of their state events. Each write of a pack
 * is a new event, so an update or an edit in the editor counts as much as the import itself.
 */
function lastWritten(group: ImportedPackGroup): number {
    return Math.max(...group.packs.map((pack) => pack.event.getTs()));
}

/**
 * The user's own packs imported from a Telegram set, found by the set's short name, compared without case as Telegram
 * compares it, and grouped by the import that made them: the parts of one import share its ID, while each pack
 * recorded without one is a group of its own. The group written last comes first (see {@link lastWritten}).
 */
export function findImportedPacks(client: MatrixClient, name: string): ImportedPackGroup[] {
    const wanted = name.toLowerCase();
    const byImport = new Map<string, ImagePack[]>();
    const withoutId: ImportedPackGroup[] = [];
    for (const pack of ImagePackStore.of(client).getOwnPacks()) {
        if (telegramImportOf(pack)?.name.toLowerCase() !== wanted) continue;
        const id = importIdOf(pack);
        if (id === undefined) withoutId.push({ packs: [pack] });
        else byImport.set(id, [...(byImport.get(id) ?? []), pack]);
    }
    const groups: ImportedPackGroup[] = [...byImport].map(([id, packs]) => ({ id, packs: packs.sort(compareParts) }));
    return [...groups, ...withoutId].sort((a, b) => lastWritten(b) - lastWritten(a));
}

/** Where a pack is, for one that has a place. */
function locationOf(pack: ImagePack | undefined): PackLocation | undefined {
    return pack?.roomId !== undefined && pack.stateKey !== undefined
        ? { roomId: pack.roomId, stateKey: pack.stateKey }
        : undefined;
}

/**
 * A sticker as its pack will keep it once uploaded to `url`, with a size as long as expected, to tell how much room it
 * takes before it is uploaded.
 */
function expectedSticker(url: string, sticker: ZipSticker): NewSticker {
    const display = stickerDisplaySize(sticker.width, sticker.height);
    // As uploadStickerImage describes a still sticker, which is its own thumbnail. An animated or video one takes no
    // more: its type is as long, its still is another upload's URL of the same length, and its flags are shorter.
    const info: ImageInfo = {
        ...display,
        mimetype: "image/webp",
        size: EXPECTED_FILE_SIZE,
        ...animatedFlags(false),
        thumbnail_url: url,
        thumbnail_info: { ...display, mimetype: "image/webp", size: EXPECTED_FILE_SIZE },
    };
    return { url, info, emoji: sticker.emoji };
}

/**
 * Makes a Telegram set read from the bot's zip into the packs to review in the editor, without uploading or saving
 * anything. Its stickers go in one pack named after the set when they fit, else in as many as they fill in
 * order, each up to {@link MAX_STICKERS_PER_PACK} stickers and {@link MAX_PACK_CONTENT_BYTES} once uploaded (as
 * expected, since nothing is uploaded yet), named "Title (1)", "Title (2)" and so on. Only the first keeps the set's
 * icon and says which stickers were left out. Each names the set as its source, with the import's ID and its part, so
 * that importing the set again can be told and its parts found.
 *
 * @param updating - The import of the set made before that an update writes over: each of the set's packs replaces
 *     the import's pack in its place, those past them are created with the same import ID, and the import's packs past
 *     the set's are left over (see {@link leftoverImportedPacks}). Without it, the set is a new import, with a new ID.
 */
export function planStickerPackImport(
    client: MatrixClient,
    parsed: ParsedStickerZip,
    updating?: ImportedPackGroup,
): StickerPackDraft[] {
    const id = updating?.id ?? newImportId();
    const record = (part: number, parts: number): ImagePackMeta => ({
        [PACK_IMPORT_FIELD]: { source: TELEGRAM, name: parsed.name, import: id, part, parts },
    });
    // For the size, numbers as long as they can be: there are never more parts than stickers
    const meta = record(parsed.stickers.length, parsed.stickers.length);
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
        meta: record(index + 1, parts.length),
        skipped: index === 0 ? parsed.skipped : undefined,
        replaces: locationOf(updating?.packs[index]),
    }));
}

/**
 * The packs of an import that its update no longer needs, as the set now fills fewer packs than the import made: those
 * past the ones the update writes over. A pack recorded without an import ID is never left over, as it is a group of
 * its own, which an update always writes over.
 */
export function leftoverImportedPacks(group: ImportedPackGroup, update: StickerPackDraft[]): ImagePack[] {
    return group.id === undefined ? [] : group.packs.slice(update.length);
}

/**
 * Deletes the packs an update of an import left over (see {@link leftoverImportedPacks}), once its parts are saved.
 * Each is read again right before, and kept unless it is still one of the user's packs and its record still names that
 * import, so that a pack changed meanwhile, as on another device, isn't lost.
 *
 * @returns whether every pack to delete was deleted
 */
export async function deleteLeftoverImportedPacks(
    client: MatrixClient,
    group: ImportedPackGroup,
    leftovers: ImagePack[],
): Promise<boolean> {
    if (group.id === undefined) return true;
    const current = new Map(
        ImagePackStore.of(client)
            .getOwnPacks()
            .map((pack) => [pack.key, pack]),
    );
    let deletedAll = true;
    for (const leftover of leftovers) {
        const pack = current.get(leftover.key);
        const location = locationOf(pack);
        if (!pack || !location || importIdOf(pack) !== group.id) continue;
        try {
            await ImagePackWriter.of(client).deletePack(location.roomId, location.stateKey);
        } catch (e) {
            logger.error("Failed to delete a pack an imported set no longer needs", e);
            deletedAll = false;
        }
    }
    return deletedAll;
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
 * Makes an imported sticker ready and uploads it as the editor does, without scaling it up (a custom emoji set's 100px
 * images stay 100px), and retries a failed upload once, after the delay a rate-limiting server asks for.
 *
 * @param onPrepared - Called once the sticker is ready to upload, such as an animated one once converted.
 * @throws StickerImageError when its file can't become a sticker
 * @throws the upload's error when it fails twice, or the signal's reason once it fires
 */
export async function uploadImportedSticker(
    client: MatrixClient,
    file: Blob,
    {
        abortController,
        progressHandler,
        onPrepared,
    }: Pick<UploadOpts, "progressHandler"> & {
        abortController: AbortController;
        onPrepared?: (prepared: PreparedStickerImage) => void;
    },
): Promise<{ url: string; info: ImageInfo }> {
    const prepared = await prepareStickerImage(file, { upscale: false, signal: abortController.signal });
    abortController.signal.throwIfAborted();
    onPrepared?.(prepared);
    const upload = (): ReturnType<typeof uploadStickerImage> =>
        uploadStickerImage(client, prepared, { abortController, progressHandler });
    return upload().catch(async (e) => {
        if (abortController.signal.aborted || e instanceof StickerImageError) throw e;
        logger.warn("Failed to upload an imported sticker, trying again", e);
        await delay(Math.min(safeGetRetryAfterMs(e, RETRY_DELAY_MS), MAX_RETRY_DELAY_MS), abortController.signal);
        return upload();
    });
}
