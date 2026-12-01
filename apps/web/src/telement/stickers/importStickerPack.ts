/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, safeGetRetryAfterMs } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { type ImagePackMeta, PACK_IMPORT_FIELD } from "./imagePackEvents";
import { type ImagePack, ImagePackStore } from "./ImagePackStore";
import {
    ImagePackWriter,
    MAX_PACK_CONTENT_BYTES,
    MAX_STICKERS_PER_PACK,
    type NewPack,
    newPackContent,
    type NewSticker,
    packContentSize,
    type PackLocation,
    PackTooLargeError,
} from "./ImagePackWriter";
import {
    type ParsedStickerZip,
    type SkippedStickers,
    StickerZipError,
    StickerZipProblem,
    type ZipSticker,
} from "./parseStickerZip";
import { preparePackIcon, prepareStickerImage, StickerImageProblem } from "./prepareStickerImage";
import { uploadStickerImage } from "./uploadStickerImage";

/** What a pack imported from Telegram names as its source in {@link PACK_IMPORT_FIELD}. */
const TELEGRAM = "telegram";

/** How many stickers are made ready and uploaded at once. */
const CONCURRENT_UPLOADS = 3;

/** How long to wait before the one retry of a failed upload, unless the server says how long. */
const RETRY_DELAY_MS = 2000;

/** The longest wait for a retry, whatever the server asks. */
const MAX_RETRY_DELAY_MS = 30_000;

/**
 * What the user may want to know about an import beyond its counts.
 */
export enum StickerImportNote {
    /** A set of masks: its stickers came in as regular ones, without their place on a face. */
    MaskAsRegular = "mask_as_regular",
    /** A set of custom emoji: it came in as a sticker pack, as Telement has no custom emoji. */
    CustomEmojiAsStickers = "custom_emoji_as_stickers",
    /** The set was too large for one pack, so it was split into several, "Title (1)", "Title (2)" and so on. */
    Split = "split",
}

/**
 * How far an import has got.
 */
export interface StickerImportProgress {
    /** Stickers made ready and uploaded so far, those that failed included. */
    done: number;
    /** Stickers to upload. */
    total: number;
    /** Whether the stickers are being uploaded or the packs saved. */
    stage: "uploading" | "saving";
}

/**
 * How to import a set.
 */
export interface StickerImportOptions {
    /** Told of the progress after each sticker, and when the packs are being saved. */
    onProgress?: (progress: StickerImportProgress) => void;
    /** Stops the import: uploads under way are cancelled, and no further pack is saved. */
    signal?: AbortSignal;
    /** Imports the set even when the user already has packs imported from it. */
    allowDuplicate?: boolean;
}

/**
 * A new pack made from an import, its stickers uploaded but the pack not saved: what the pack editor opens on to review
 * it (see `openPackEditor`), or what {@link importStickerPack} saves.
 */
export type StickerPackDraft = NewPack & Required<Pick<NewPack, "stickers">>;

/**
 * An import made ready, nothing saved yet.
 */
export interface PreparedStickerImport {
    /** The packs to create, one unless the set had to be split. */
    packs: StickerPackDraft[];
    /** The set's stickers left out: animated and video ones, and those that couldn't be read or uploaded. */
    skipped: SkippedStickers;
    /** Stickers imported without emoji, which the pack editor asks emoji for before saving. */
    withoutEmoji: number;
    notes: StickerImportNote[];
}

/**
 * An import saved.
 */
export interface StickerImportResult extends Omit<PreparedStickerImport, "packs"> {
    /** The packs created in the user's pack room, enabled, in order. */
    packs: PackLocation[];
    /** How many stickers the packs hold together. */
    imported: number;
}

/**
 * The user already has packs imported from the set.
 */
export class PackAlreadyImportedError extends Error {
    public constructor(public readonly packs: ImagePack[]) {
        super(`The sticker set was imported before, into ${packs.length} pack(s)`);
        this.name = "PackAlreadyImportedError";
    }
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
 * Runs a task on each item, a few at once, keeping the items' order, and takes no further item once the signal fires.
 */
async function mapConcurrently<T, R>(items: T[], signal: AbortSignal, task: (item: T) => Promise<R>): Promise<R[]> {
    const results = new Array<R>(items.length);
    let next = 0;
    const work = async (): Promise<void> => {
        while (next < items.length) {
            signal.throwIfAborted();
            const index = next++;
            results[index] = await task(items[index]);
        }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENT_UPLOADS, items.length) }, work));
    return results;
}

/**
 * Makes a sticker ready and uploads it, trying the upload once more if it fails, after the time a rate-limiting server
 * asks for.
 *
 * @returns the sticker for its pack, or nothing if its image can't become a sticker
 */
async function uploadSticker(
    client: MatrixClient,
    sticker: ZipSticker,
    abortController: AbortController,
): Promise<NewSticker | undefined> {
    try {
        // Kept at its own size when smaller than 512px, as a custom emoji set's 100px images are made
        const prepared = await prepareStickerImage(sticker.blob, { upscale: false });
        const upload = (): ReturnType<typeof uploadStickerImage> =>
            uploadStickerImage(client, prepared, { abortController });
        const { url, info } = await upload().catch(async (e) => {
            if (abortController.signal.aborted || e instanceof StickerImageProblem) throw e;
            logger.warn("Failed to upload an imported sticker, trying again", e);
            await delay(Math.min(safeGetRetryAfterMs(e, RETRY_DELAY_MS), MAX_RETRY_DELAY_MS), abortController.signal);
            return upload();
        });
        return { url, info, emoji: sticker.emoji };
    } catch (e) {
        if (!(e instanceof StickerImageProblem)) throw e;
        logger.warn("An imported sticker can't become a sticker", e);
        return undefined;
    }
}

/**
 * Uploads the set's icon, made small as the editor makes icons.
 *
 * @returns its URL, or nothing if it failed, as the pack then shows its first sticker
 */
async function uploadIcon(
    client: MatrixClient,
    icon: Blob,
    abortController: AbortController,
): Promise<string | undefined> {
    try {
        const file = await preparePackIcon(icon);
        const { content_uri: url } = await client.uploadContent(file, {
            type: file.type,
            includeFilename: false,
            abortController,
        });
        return url;
    } catch (e) {
        if (abortController.signal.aborted) throw e;
        logger.warn("Failed to upload an imported sticker set's icon", e);
        return undefined;
    }
}

/**
 * Whether a pack can be saved in one state event and edited in Telement's editor.
 */
function fits(pack: NewPack): boolean {
    return (
        (pack.stickers?.length ?? 0) <= MAX_STICKERS_PER_PACK &&
        packContentSize(newPackContent(pack)) <= MAX_PACK_CONTENT_BYTES
    );
}

/**
 * The packs a set's stickers go in: one, under the set's title, when they fit, else as many as they fill in order, each
 * up to {@link MAX_STICKERS_PER_PACK} stickers and {@link MAX_PACK_CONTENT_BYTES}, named "Title (1)", "Title (2)" and
 * so on. Only the first keeps the set's icon, so that the others show their own first sticker.
 *
 * @throws PackTooLargeError if a single sticker can't fit in a pack
 */
function splitIntoPacks(whole: StickerPackDraft): StickerPackDraft[] {
    if (fits(whole)) return [whole];
    const part = (index: number, stickers: NewSticker[]): StickerPackDraft => ({
        name: `${whole.name} (${index + 1})`,
        avatarUrl: index === 0 ? whole.avatarUrl : undefined,
        stickers,
        meta: whole.meta,
    });
    const packs: StickerPackDraft[] = [];
    let stickers: NewSticker[] = [];
    for (const sticker of whole.stickers) {
        if (stickers.length > 0 && !fits(part(packs.length, [...stickers, sticker]))) {
            packs.push(part(packs.length, stickers));
            stickers = [];
        }
        stickers.push(sticker);
    }
    packs.push(part(packs.length, stickers));
    const tooLarge = packs.find((pack) => !fits(pack));
    if (tooLarge) throw new PackTooLargeError(packContentSize(newPackContent(tooLarge)));
    return packs;
}

/**
 * Makes a Telegram set read from the bot's zip ready to become packs, without saving anything: each still sticker made
 * ready (`prepareStickerImage`) and uploaded (`uploadStickerImage`), a few at once, keeping its emoji, and the set's
 * still icon made small and uploaded. The packs are named after the set, split when it holds more than a pack may
 * (see {@link splitIntoPacks}), and name the set as their source, so that importing it again can be told. A mask set
 * comes in as regular stickers and a custom emoji set as a sticker pack, as the notes say. A sticker whose image can't
 * be read is left out and counted; any other failed upload, tried twice, fails the import.
 *
 * @throws PackAlreadyImportedError when the user has packs imported from the set already, unless allowed
 * @throws StickerZipProblem when no sticker could be uploaded
 * @throws PackTooLargeError when a single sticker can't fit in a pack
 * @throws the signal's reason when it fires
 */
export async function prepareStickerPackImport(
    client: MatrixClient,
    parsed: ParsedStickerZip,
    { onProgress, signal, allowDuplicate = false }: StickerImportOptions = {},
): Promise<PreparedStickerImport> {
    signal?.throwIfAborted();
    if (!allowDuplicate) {
        const imported = findImportedPacks(client, parsed.name);
        if (imported.length > 0) throw new PackAlreadyImportedError(imported);
    }

    // One controller for every upload, stopped by the caller's signal or by the first upload to fail
    const uploads = new AbortController();
    const stop = (): void => uploads.abort(signal?.reason);
    signal?.addEventListener("abort", stop);
    try {
        const total = parsed.stickers.length;
        let done = 0;
        onProgress?.({ done, total, stage: "uploading" });
        const avatarUrl = parsed.icon ? await uploadIcon(client, parsed.icon, uploads) : undefined;
        const uploaded = await mapConcurrently(parsed.stickers, uploads.signal, async (sticker) => {
            const result = await uploadSticker(client, sticker, uploads);
            uploads.signal.throwIfAborted();
            onProgress?.({ done: ++done, total, stage: "uploading" });
            return result;
        });

        const stickers = uploaded.filter((sticker): sticker is NewSticker => sticker !== undefined);
        const skipped = { ...parsed.skipped, invalid: parsed.skipped.invalid + uploaded.length - stickers.length };
        if (stickers.length === 0) throw new StickerZipProblem(StickerZipError.Empty, { skipped });

        const meta: ImagePackMeta = { [PACK_IMPORT_FIELD]: { source: TELEGRAM, name: parsed.name } };
        const packs = splitIntoPacks({ name: parsed.title, avatarUrl, stickers, meta });
        const notes: StickerImportNote[] = [];
        if (parsed.stickerType === "mask") notes.push(StickerImportNote.MaskAsRegular);
        if (parsed.stickerType === "custom_emoji") notes.push(StickerImportNote.CustomEmojiAsStickers);
        if (packs.length > 1) notes.push(StickerImportNote.Split);
        const withoutEmoji = stickers.filter((sticker) => sticker.emoji.length === 0).length;
        return { packs, skipped, withoutEmoji, notes };
    } catch (e) {
        uploads.abort();
        signal?.throwIfAborted();
        throw e;
    } finally {
        signal?.removeEventListener("abort", stop);
    }
}

/**
 * Imports a Telegram set read from the bot's zip into the user's own packs: made ready as
 * {@link prepareStickerPackImport} says, then each pack created in the user's pack room and enabled. Firing the signal
 * while the packs are saved stops before the next one.
 *
 * @throws as {@link prepareStickerPackImport} does, and as `ImagePackWriter.createPack` does
 * @knipignore - for the import's entry points, which the user is still picking
 */
export async function importStickerPack(
    client: MatrixClient,
    parsed: ParsedStickerZip,
    options: StickerImportOptions = {},
): Promise<StickerImportResult> {
    const { packs, ...result } = await prepareStickerPackImport(client, parsed, options);
    const { onProgress, signal } = options;
    const total = parsed.stickers.length;
    onProgress?.({ done: total, total, stage: "saving" });

    const writer = ImagePackWriter.of(client);
    const locations: PackLocation[] = [];
    for (const pack of packs) {
        signal?.throwIfAborted();
        locations.push(await writer.createPack(pack));
    }
    const imported = packs.reduce((sum, pack) => sum + pack.stickers.length, 0);
    return { ...result, packs: locations, imported };
}
