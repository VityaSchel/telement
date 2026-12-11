/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type UnzipFileInfo, unzipSync } from "fflate";

import { sniffStickerType, TGS, WEBM } from "./prepareStickerImage";
import { stickerEmojiList } from "./stickerEmoji";

/*
 * Reads the zip the telegram-stickers-zip bot sends for a Telegram sticker set: Telegram's original files, named by a
 * counter, and a manifest.json describing them (FORMAT.md in the bot's repository). The bot converts nothing, so the
 * zip holds WebP still stickers, TGS (gzipped Lottie) animated ones and WebM video ones, which Telement imports as they
 * are, converting the animated ones to WebM as they upload. Everything in the zip is untrusted.
 */

/** The biggest zip read: the bot's are at most 50 MB, the Bot API's upload limit. */
export const MAX_STICKER_ZIP_BYTES = 64 * 1024 * 1024;

/** The most entries a zip may hold: up to 200 stickers (a custom emoji set's limit), the icon and the manifest. */
export const MAX_STICKER_ZIP_ENTRIES = 256;

/** The biggest entry, once extracted: Telegram's largest files are still stickers of 512 KB. */
export const MAX_STICKER_ZIP_ENTRY_BYTES = 1024 * 1024;

/** The most all entries may take once extracted: the bot keeps a set's files to 48 MB. */
export const MAX_STICKER_ZIP_TOTAL_BYTES = 64 * 1024 * 1024;

/** Telegram's limit on a set's title. */
const MAX_TITLE_LENGTH = 64;

const FORMAT = "telegram-stickers-zip";
const VERSION = 1;
const SOURCE = "telegram";
const MANIFEST = "manifest.json";

/** The only names the bot gives entries: the manifest, the set's icon and the stickers' counter names. */
const ENTRY_NAME = /^(?:manifest\.json|icon\.(?:webp|tgs|webm)|[0-9]{3}\.(?:webp|tgs|webm))$/;
const STICKER_FILE = /^[0-9]{3}\.(webp|tgs|webm)$/;
const ICON_FILE = /^icon\.(webp|tgs|webm)$/;
/** A set's short name, as in `t.me/addstickers/<name>`. */
const SET_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
/** Control characters and the marks that override the text's direction, which have no place in a title. */
const UNSAFE_TITLE_CHARACTERS = /[\p{Cc}‪-‮⁦-⁩]/gu;

const STORED = 0;
const DEFLATED = 8;

/**
 * What a sticker's file is: a WebP image, a TGS animation (gzipped Lottie) or a WebM video.
 */
export type TelegramStickerKind = "still" | "animated" | "video";

const EXTENSIONS: Record<TelegramStickerKind, string> = { still: "webp", animated: "tgs", video: "webm" };

/** The type of each kind's file, which its first bytes must show. */
export const STICKER_KIND_TYPES: Record<TelegramStickerKind, string> = {
    still: "image/webp",
    animated: TGS,
    video: WEBM,
};

/**
 * What a Telegram set holds: stickers, masks (stickers placed on faces in photos) or custom emoji.
 */
export type TelegramStickerType = "regular" | "mask" | "custom_emoji";

/**
 * A sticker read from the zip.
 */
export interface ZipSticker {
    /** Telegram's ID of its document, for one from the user's own account rather than a zip. */
    documentId?: string;
    /** Telegram's original file, with the type of its kind. */
    blob: Blob;
    /** Its emoji, as a sticker keeps them: emoji only, without repeats, 20 at most. Possibly none. */
    emoji: string[];
    kind: TelegramStickerKind;
    /** Its size in pixels, as Telegram reports it. */
    width: number;
    height: number;
}

/**
 * A Telegram sticker set read from the bot's zip.
 */
export interface ParsedStickerZip {
    /** The set's title, cleaned up, to name the pack; its short name when it has none. */
    title: string;
    /** The set's short name, as in `t.me/addstickers/<name>`, which tells the set again on a later import. */
    name: string;
    stickerType: TelegramStickerType;
    /** The set's icon, a WebP, TGS or WebM file with the type of its kind. */
    icon?: Blob;
    /** The stickers, in the set's order. */
    stickers: ZipSticker[];
    /**
     * How many stickers were left out: described wrongly by the manifest, missing, or not the file their kind
     * says.
     */
    skipped: number;
}

/**
 * Why a zip can't be imported.
 */
export enum StickerZipError {
    /** Not a zip, or a damaged one. */
    NotZip = "not_zip",
    /** A zip without manifest.json. */
    NoManifest = "no_manifest",
    /** manifest.json isn't JSON, or lacks what the format requires. */
    BadManifest = "bad_manifest",
    /** The zip of something other than the bot: its manifest names another format or source. */
    UnknownFormat = "unknown_format",
    /** A version of the format Telement doesn't know, such as one from a newer bot. */
    UnsupportedVersion = "unsupported_version",
    /** Above a cap on the zip's size, its number of entries, or their sizes. */
    TooLarge = "too_large",
    /** An entry the bot never writes: an odd or repeated name, a folder, or an unknown compression. */
    BadEntry = "bad_entry",
    /** No sticker that can be read. */
    Empty = "empty",
}

/**
 * A zip that can't be imported, and why.
 */
export class StickerZipProblem extends Error {
    /** For {@link StickerZipError.UnsupportedVersion}, the manifest's version when it is a number. */
    public readonly version?: number;

    public constructor(
        public readonly reason: StickerZipError,
        { version }: { version?: number } = {},
    ) {
        super(`The sticker zip can't be imported: ${reason}`);
        this.name = "StickerZipProblem";
        this.version = version;
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isKind(value: unknown): value is TelegramStickerKind {
    return value === "still" || value === "animated" || value === "video";
}

function isSize(value: unknown): value is number {
    return Number.isSafeInteger(value) && (value as number) > 0;
}

/**
 * Runs fflate's unzip, telling a damaged or foreign file from the problems the filter finds.
 */
function unzip(data: Uint8Array, filter: (file: UnzipFileInfo) => boolean): Record<string, Uint8Array> {
    try {
        return unzipSync(data, { filter });
    } catch (e) {
        if (e instanceof StickerZipProblem) throw e;
        throw new StickerZipProblem(StickerZipError.NotZip);
    }
}

/**
 * Checks every entry's name, size and compression against what the bot writes and the caps, before anything is
 * extracted, and extracts only the manifest.
 *
 * @returns each entry's size once extracted, by name, and the manifest's bytes if there is one
 */
function readEntries(data: Uint8Array): { sizes: Map<string, number>; manifest?: Uint8Array } {
    const sizes = new Map<string, number>();
    let total = 0;
    const files = unzip(data, ({ name, size, originalSize, compression }) => {
        if (sizes.size >= MAX_STICKER_ZIP_ENTRIES) throw new StickerZipProblem(StickerZipError.TooLarge);
        if (!ENTRY_NAME.test(name) || sizes.has(name)) throw new StickerZipProblem(StickerZipError.BadEntry);
        if (compression !== STORED && compression !== DEFLATED) throw new StickerZipProblem(StickerZipError.BadEntry);
        if (compression === STORED && size !== originalSize) throw new StickerZipProblem(StickerZipError.BadEntry);
        total += originalSize;
        if (Math.max(size, originalSize) > MAX_STICKER_ZIP_ENTRY_BYTES || total > MAX_STICKER_ZIP_TOTAL_BYTES) {
            throw new StickerZipProblem(StickerZipError.TooLarge);
        }
        sizes.set(name, originalSize);
        return name === MANIFEST;
    });
    return { sizes, manifest: files[MANIFEST] };
}

/**
 * The manifest as an object, once its format and version are the bot's.
 */
function parseManifest(bytes: Uint8Array): Record<string, unknown> {
    let manifest: unknown;
    try {
        manifest = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
        throw new StickerZipProblem(StickerZipError.BadManifest);
    }
    if (!isRecord(manifest)) throw new StickerZipProblem(StickerZipError.BadManifest);
    if (manifest.format !== FORMAT) throw new StickerZipProblem(StickerZipError.UnknownFormat);
    // The version comes before anything else, which a later version may change
    if (manifest.version !== VERSION) {
        const version = typeof manifest.version === "number" ? manifest.version : undefined;
        throw new StickerZipProblem(StickerZipError.UnsupportedVersion, { version });
    }
    if (manifest.source !== SOURCE) throw new StickerZipProblem(StickerZipError.UnknownFormat);
    return manifest;
}

/**
 * A title fit to name a pack: without control characters or direction overrides, spaces collapsed, as long as
 * Telegram allows at most, else the set's short name.
 */
export function cleanTitle(title: string, name: string): string {
    const text = title.replace(UNSAFE_TITLE_CHARACTERS, " ").replace(/\s+/gu, " ").trim();
    return Array.from(text).slice(0, MAX_TITLE_LENGTH).join("").trim() || name;
}

/** The kind of the set's icon by its name, for one of the bot's names. */
function iconFileKind(name: string): TelegramStickerKind | undefined {
    const extension = ICON_FILE.exec(name)?.[1];
    return (Object.keys(EXTENSIONS) as TelegramStickerKind[]).find((kind) => EXTENSIONS[kind] === extension);
}

function stickerType(value: unknown): TelegramStickerType {
    return value === "mask" || value === "custom_emoji" ? value : "regular";
}

/** A sticker as the manifest describes it, with the name of its file. */
type ManifestSticker = Omit<ZipSticker, "blob"> & { file: string };

/**
 * A sticker of the manifest, if it is described as the format says: a counter name whose extension matches its kind,
 * a list of emoji and its size.
 */
function readManifestSticker(value: unknown): ManifestSticker | undefined {
    if (!isRecord(value)) return undefined;
    const { file, kind, emoji, width, height } = value;
    if (typeof file !== "string" || !isKind(kind) || STICKER_FILE.exec(file)?.[1] !== EXTENSIONS[kind])
        return undefined;
    if (!Array.isArray(emoji) || !isSize(width) || !isSize(height)) return undefined;
    return { file, kind, emoji: stickerEmojiList(emoji), width, height };
}

/**
 * Reads a Telegram sticker set from the zip the telegram-stickers-zip bot sends. The zip is read into memory once,
 * within {@link MAX_STICKER_ZIP_BYTES}, and every entry is checked before any is extracted: only the bot's names, each
 * once, within the caps on their number and sizes. Only the manifest, the stickers it names and the icon are then
 * extracted, each file checked by its first bytes against the kind it claims (WebP, TGS or WebM; what is inside is
 * checked as it is made a sticker). Stickers the manifest describes wrongly, or whose file isn't what it claims, are
 * counted and left out, and files the manifest doesn't name are left in the zip, as a later bot may add some. Fields
 * the format may gain within its version are ignored.
 *
 * @throws StickerZipProblem when the zip can't be imported, or holds no sticker that can be read
 */
export async function parseStickerZip(file: Blob): Promise<ParsedStickerZip> {
    if (file.size > MAX_STICKER_ZIP_BYTES) throw new StickerZipProblem(StickerZipError.TooLarge);
    const data = new Uint8Array(await file.arrayBuffer());

    const { sizes, manifest: manifestBytes } = readEntries(data);
    if (!manifestBytes) throw new StickerZipProblem(StickerZipError.NoManifest);
    const manifest = parseManifest(manifestBytes);
    const { name, title, stickers, icon } = manifest;
    if (typeof name !== "string" || !SET_NAME.test(name) || typeof title !== "string" || !Array.isArray(stickers)) {
        throw new StickerZipProblem(StickerZipError.BadManifest);
    }
    if (stickers.length > MAX_STICKER_ZIP_ENTRIES) throw new StickerZipProblem(StickerZipError.TooLarge);

    let skipped = 0;
    const used = new Set<string>();
    const listed: ManifestSticker[] = [];
    for (const value of stickers) {
        const sticker = readManifestSticker(value);
        if (!sticker || !sizes.has(sticker.file) || used.has(sticker.file)) {
            skipped++;
            continue;
        }
        used.add(sticker.file);
        listed.push(sticker);
    }

    const iconKind = typeof icon === "string" && sizes.has(icon) ? iconFileKind(icon) : undefined;
    const wanted = new Set(listed.map((sticker) => sticker.file));
    if (iconKind) wanted.add(icon as string);
    const files = unzip(data, ({ name }) => wanted.has(name));
    /** An extracted file as the kind it claims to be, if it is whole and starts as one does. */
    const extracted = async (entry: string, kind: TelegramStickerKind): Promise<Blob | undefined> => {
        const bytes = files[entry];
        if (bytes?.length !== sizes.get(entry)) return undefined;
        const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: STICKER_KIND_TYPES[kind] });
        return (await sniffStickerType(blob)) === STICKER_KIND_TYPES[kind] ? blob : undefined;
    };

    const parsed: ZipSticker[] = [];
    for (const { file: entry, ...sticker } of listed) {
        const blob = await extracted(entry, sticker.kind);
        if (blob) parsed.push({ blob, ...sticker });
        else skipped++;
    }
    if (parsed.length === 0) throw new StickerZipProblem(StickerZipError.Empty);

    return {
        title: cleanTitle(title, name),
        name,
        stickerType: stickerType(manifest.sticker_type),
        icon: iconKind ? await extracted(icon as string, iconKind) : undefined,
        stickers: parsed,
        skipped,
    };
}
