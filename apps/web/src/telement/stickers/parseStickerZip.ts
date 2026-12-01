/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type UnzipFileInfo, unzipSync } from "fflate";

import { sniffStickerType } from "./prepareStickerImage";
import { stickerEmojiList } from "./stickerEmoji";

/*
 * Reads the zip the telegram-stickers-zip bot sends for a Telegram sticker set: Telegram's original files, named by a
 * counter, and a manifest.json describing them (FORMAT.md in the bot's repository). The bot converts nothing, so the
 * zip holds WebP still stickers, TGS (gzipped Lottie) animated ones and WebM video ones; Telement imports the still
 * ones for now and counts the others. Everything in the zip is untrusted.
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
const ICON_FILES: ReadonlySet<unknown> = new Set(["icon.webp", "icon.tgs", "icon.webm"]);
const STILL_ICON = "icon.webp";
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

/**
 * What a Telegram set holds: stickers, masks (stickers placed on faces in photos) or custom emoji.
 */
export type TelegramStickerType = "regular" | "mask" | "custom_emoji";

/**
 * A sticker read from the zip.
 */
export interface ZipSticker {
    /** Telegram's original file. */
    blob: Blob;
    /** Its emoji, as a sticker keeps them: emoji only, without repeats, 20 at most. Possibly none. */
    emoji: string[];
    kind: TelegramStickerKind;
    /** Its size in pixels, as Telegram reports it. */
    width: number;
    height: number;
}

/**
 * How many of a set's stickers were left out, by why.
 */
export interface SkippedStickers {
    /** TGS animations, which Telement doesn't import yet. */
    animated: number;
    /** WebM videos, which Telement doesn't import yet. */
    video: number;
    /** Stickers the manifest describes wrongly, whose file is missing, or whose image can't be read. */
    invalid: number;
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
    /** The set's icon, when it is a still WebP. */
    icon?: Blob;
    /** The stickers Telement can import, in the set's order: its still ones, for now. */
    stickers: ZipSticker[];
    skipped: SkippedStickers;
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
    /**
     * An entry the bot never writes: an odd or repeated name, a folder, a file the manifest doesn't name, or an unknown
     * compression.
     */
    BadEntry = "bad_entry",
    /** No sticker Telement can import, as {@link StickerZipProblem.skipped} tells. */
    Empty = "empty",
}

/**
 * A zip that can't be imported, and why.
 */
export class StickerZipProblem extends Error {
    /** For {@link StickerZipError.UnsupportedVersion}, the manifest's version when it is a number. */
    public readonly version?: number;
    /** For {@link StickerZipError.Empty}, the stickers left out. */
    public readonly skipped?: SkippedStickers;

    public constructor(
        public readonly reason: StickerZipError,
        { version, skipped }: { version?: number; skipped?: SkippedStickers } = {},
    ) {
        super(`The sticker zip can't be imported: ${reason}`);
        this.name = "StickerZipProblem";
        this.version = version;
        this.skipped = skipped;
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
function cleanTitle(title: string, name: string): string {
    const text = title.replace(UNSAFE_TITLE_CHARACTERS, " ").replace(/\s+/gu, " ").trim();
    return Array.from(text).slice(0, MAX_TITLE_LENGTH).join("").trim() || name;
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
 * once, within the caps on their number and sizes, and each named by the manifest. Only the manifest, the still
 * stickers and a still icon are then extracted; animated and video stickers are counted and left in the zip, as are
 * stickers the manifest describes wrongly or whose file isn't the WebP it claims to be. Fields the format may gain
 * within its version are ignored.
 *
 * @throws StickerZipProblem when the zip can't be imported, or holds no sticker Telement can import
 * @knipignore - for the import's entry points, which the user is still picking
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

    // Every entry must be one the manifest names, even one of a sticker it describes wrongly
    const named = new Set<unknown>([MANIFEST, ...(ICON_FILES.has(icon) ? [icon] : [])]);
    for (const sticker of stickers) if (isRecord(sticker)) named.add(sticker.file);
    for (const entry of sizes.keys()) if (!named.has(entry)) throw new StickerZipProblem(StickerZipError.BadEntry);

    const skipped: SkippedStickers = { animated: 0, video: 0, invalid: 0 };
    const used = new Set<string>();
    const still: ManifestSticker[] = [];
    for (const value of stickers) {
        const sticker = readManifestSticker(value);
        if (!sticker || !sizes.has(sticker.file) || used.has(sticker.file)) {
            skipped.invalid++;
            continue;
        }
        used.add(sticker.file);
        if (sticker.kind === "animated") skipped.animated++;
        else if (sticker.kind === "video") skipped.video++;
        else still.push(sticker);
    }

    const wanted = new Set(still.map((sticker) => sticker.file));
    if (icon === STILL_ICON && sizes.has(STILL_ICON)) wanted.add(STILL_ICON);
    const files = unzip(data, ({ name }) => wanted.has(name));
    /** An extracted file as a WebP image, if it is whole and is one. */
    const webp = async (entry: string): Promise<Blob | undefined> => {
        const bytes = files[entry];
        if (bytes?.length !== sizes.get(entry)) return undefined;
        const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "image/webp" });
        return (await sniffStickerType(blob)) === "image/webp" ? blob : undefined;
    };

    const parsed: ZipSticker[] = [];
    for (const { file: entry, ...sticker } of still) {
        const blob = await webp(entry);
        if (blob) parsed.push({ blob, ...sticker });
        else skipped.invalid++;
    }
    if (parsed.length === 0) throw new StickerZipProblem(StickerZipError.Empty, { skipped });

    return {
        title: cleanTitle(title, name),
        name,
        stickerType: stickerType(manifest.sticker_type),
        icon: wanted.has(STILL_ICON) ? await webp(STILL_ICON) : undefined,
        stickers: parsed,
        skipped,
    };
}
