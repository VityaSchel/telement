/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type UnzipFileInfo, unzipSync } from "fflate";

import { MAX_STICKER_ZIP_BYTES, StickerZipError, StickerZipProblem } from "../stickers/parseStickerZip";

/*
 * Reads the zip of GIFs the telegram-stickers-zip bot sends for the GIFs someone forwards it: Telegram's files, nearly
 * all MP4s without sound, named by a counter, and a manifest.json of version 2 of the bot's format (FORMAT.md in the
 * bot's repository). Everything in the zip is untrusted.
 */

const FORMAT = "telegram-stickers-zip";
const VERSION = 2;
const SOURCE = "telegram";
const CONTENT = "gifs";
const MANIFEST = "manifest.json";

/** At most 200 GIFs, as Telegram keeps with Premium, and the manifest. */
export const MAX_GIF_ZIP_ENTRIES = 201;
/** The Bot API's limit on a file the bot downloads. */
export const MAX_GIF_ZIP_ENTRY_BYTES = 20 * 1000 * 1000;
/** The bot keeps a zip's files to 48 MB. */
export const MAX_GIF_ZIP_TOTAL_BYTES = 64 * 1024 * 1024;

const ENTRY_NAME = /^(?:manifest\.json|[0-9]{3}\.(?:mp4|gif))$/;
const GIF_FILE = /^[0-9]{3}\.(mp4|gif)$/;

const STORED = 0;
const DEFLATED = 8;

/** What a GIF's file is: an MP4, as Telegram keeps nearly every GIF, or the GIF itself. */
export type ZipGifKind = "mp4" | "gif";

const TYPES: Record<ZipGifKind, string> = { mp4: "video/mp4", gif: "image/gif" };

/** A GIF read from the zip. */
export interface ZipGif {
    /** Telegram's file, with the type of its kind. */
    blob: Blob;
    kind: ZipGifKind;
    /** Its size in pixels and length in seconds, as Telegram reports them. */
    width: number;
    height: number;
    duration: number;
}

/** The GIFs of the bot's zip. */
export interface ParsedGifZip {
    gifs: ZipGif[];
    /** How many were left out: described wrongly by the manifest, missing, repeated, or not the file they claim. */
    skipped: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSize(value: unknown): value is number {
    return Number.isSafeInteger(value) && (value as number) > 0;
}

function unzip(data: Uint8Array, filter: (file: UnzipFileInfo) => boolean): Record<string, Uint8Array> {
    try {
        return unzipSync(data, { filter });
    } catch (e) {
        if (e instanceof StickerZipProblem) throw e;
        throw new StickerZipProblem(StickerZipError.NotZip);
    }
}

function readJson(bytes: Uint8Array): unknown {
    try {
        return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
        return undefined;
    }
}

/** Whether a manifest is that of a zip of GIFs. */
function isGifManifest(manifest: unknown): manifest is Record<string, unknown> {
    return (
        isRecord(manifest) &&
        manifest.format === FORMAT &&
        manifest.version === VERSION &&
        manifest.source === SOURCE &&
        manifest.content === CONTENT
    );
}

/**
 * Whether a file is the bot's zip of GIFs rather than of a sticker set, by its manifest alone. Anything else, a zip
 * that can't be read included, is left to the sticker set import to refuse.
 */
export async function isGifZip(file: Blob): Promise<boolean> {
    if (file.size > MAX_STICKER_ZIP_BYTES) return false;
    try {
        let entries = 0;
        const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
            filter: ({ name }) => {
                if (++entries > MAX_GIF_ZIP_ENTRIES) throw new Error("Too many entries");
                return name === MANIFEST;
            },
        });
        return files[MANIFEST] !== undefined && isGifManifest(readJson(files[MANIFEST]));
    } catch {
        return false;
    }
}

/** The first bytes of each kind of file. */
function startsAs(bytes: Uint8Array, kind: ZipGifKind): boolean {
    const text = (from: number, to: number): string => String.fromCharCode(...bytes.subarray(from, to));
    return kind === "mp4" ? text(4, 8) === "ftyp" : text(0, 4) === "GIF8";
}

/**
 * Reads the GIFs of the bot's zip of GIFs. Every entry is checked before any is extracted: only the bot's names,
 * each once, within the caps on their number and sizes. GIFs the manifest describes wrongly, or whose file doesn't
 * start as its kind does, are counted and left out.
 *
 * @throws StickerZipProblem when the zip can't be imported, or holds no GIF that can be read
 */
export async function parseGifZip(file: Blob): Promise<ParsedGifZip> {
    if (file.size > MAX_STICKER_ZIP_BYTES) throw new StickerZipProblem(StickerZipError.TooLarge);
    const data = new Uint8Array(await file.arrayBuffer());

    const sizes = new Map<string, number>();
    let total = 0;
    const { [MANIFEST]: manifestBytes } = unzip(data, ({ name, size, originalSize, compression }) => {
        if (sizes.size >= MAX_GIF_ZIP_ENTRIES) throw new StickerZipProblem(StickerZipError.TooLarge);
        if (!ENTRY_NAME.test(name) || sizes.has(name)) throw new StickerZipProblem(StickerZipError.BadEntry);
        if (compression !== STORED && compression !== DEFLATED) throw new StickerZipProblem(StickerZipError.BadEntry);
        if (compression === STORED && size !== originalSize) throw new StickerZipProblem(StickerZipError.BadEntry);
        total += originalSize;
        if (Math.max(size, originalSize) > MAX_GIF_ZIP_ENTRY_BYTES || total > MAX_GIF_ZIP_TOTAL_BYTES) {
            throw new StickerZipProblem(StickerZipError.TooLarge);
        }
        sizes.set(name, originalSize);
        return name === MANIFEST;
    });
    if (!manifestBytes) throw new StickerZipProblem(StickerZipError.NoManifest);
    const manifest = readJson(manifestBytes);
    if (!isGifManifest(manifest) || !Array.isArray(manifest.gifs)) {
        throw new StickerZipProblem(StickerZipError.BadManifest);
    }
    if (manifest.gifs.length >= MAX_GIF_ZIP_ENTRIES) throw new StickerZipProblem(StickerZipError.TooLarge);

    let skipped = 0;
    const listed: (Omit<ZipGif, "blob"> & { file: string })[] = [];
    for (const value of manifest.gifs) {
        const kind = isRecord(value) && typeof value.file === "string" ? GIF_FILE.exec(value.file)?.[1] : undefined;
        if (
            !isRecord(value) ||
            !kind ||
            !sizes.has(value.file as string) ||
            listed.some((g) => g.file === value.file)
        ) {
            skipped++;
            continue;
        }
        if (!isSize(value.width) || !isSize(value.height)) {
            skipped++;
            continue;
        }
        const duration = Number.isSafeInteger(value.duration) && (value.duration as number) >= 0 ? value.duration : 0;
        listed.push({
            file: value.file as string,
            kind: kind as ZipGifKind,
            width: value.width,
            height: value.height,
            duration: duration as number,
        });
    }

    const wanted = new Set(listed.map((gif) => gif.file));
    const files = unzip(data, ({ name }) => wanted.has(name));
    const gifs: ZipGif[] = [];
    for (const { file: entry, ...gif } of listed) {
        const bytes = files[entry];
        if (bytes?.length !== sizes.get(entry) || !startsAs(bytes, gif.kind)) {
            skipped++;
            continue;
        }
        gifs.push({ blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: TYPES[gif.kind] }), ...gif });
    }
    if (gifs.length === 0) throw new StickerZipProblem(StickerZipError.Empty);
    return { gifs, skipped };
}
