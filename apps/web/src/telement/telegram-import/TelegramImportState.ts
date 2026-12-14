/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { TelegramImportAvailability } from "../../BasePlatform";
import type { GifImportResult } from "../gifs/importGifs";

/**
 * What tells a GIF or a favorite sticker imported from Telegram on a later import: `telegram:` and the document's ID.
 */
export function telegramImportKey(id: string): string {
    return `telegram:${id}`;
}

/** A saved GIF or a sticker of the user's Telegram account. */
export interface TelegramFileEntry {
    /** Telegram's ID of the document. */
    id: string;
    mimetype: string;
    size: number;
    width?: number;
    height?: number;
    /** A sticker's emoji. */
    emoji: string[];
    /** Whether Telegram has a small preview of it, which {@link TelegramImport.loadThumbs} gets. */
    hasThumb: boolean;
}

/** An installed sticker set, or custom emoji set, of the user's Telegram account. */
export interface TelegramSetEntry {
    id: string;
    title: string;
    /** As in `t.me/addstickers/<name>`, which tells the set again on a later import. */
    shortName: string;
    count: number;
    /** Once its stickers are known: "static" (WebP), "animated" (TGS), "video" (WebM) or "mixed". */
    kind?: string;
    /** The sticker that stands for the set, whose preview stands for it in a list. */
    cover?: string;
    /** Its stickers, once known. */
    stickers?: TelegramFileEntry[];
}

/** What the user's Telegram account has to import. */
export interface TelegramLibrary {
    gifs: TelegramFileEntry[];
    /** The favorite stickers, the newest first, of installed sets and others. */
    favorites: TelegramFileEntry[];
    stickerSets: TelegramSetEntry[];
    /** Listed for a later feature; not imported yet. */
    emojiSets: TelegramSetEntry[];
    /** Whether every sticker set's stickers are known, which importing a set needs. */
    complete: boolean;
}

/**
 * Why a step failed, by the helper's code: `invalidPhone`, `phoneBanned`, `codeInvalid`, `codeExpired`,
 * `passwordInvalid`, `signUpRequired`, `tooManyAttempts`, `floodWait` (with `seconds`), `notConfigured`, `notSignedIn`,
 * `network`, `exited` (the helper stopped), `unknown`.
 */
export interface TelegramImportError {
    code: string;
    seconds?: number;
}

/** What the user chose to import. */
export interface TelegramImportChoice {
    gifs: boolean;
    favorites: boolean;
    /** IDs of sticker sets. */
    sets: string[];
}

/** How importing the favorite stickers went. */
export interface FavoriteImportResult {
    added: number;
    failed: number;
    /** Those the favorites had no room for. */
    leftOut: number;
}

/** How an import went. */
export interface TelegramImportResult {
    gifs: GifImportResult;
    favorites: FavoriteImportResult;
    /** Sticker sets saved, and those that couldn't be read or saved. */
    sets: { imported: number; failed: number };
}

/** Where the import is, for the dialog to show. */
export type TelegramImportState =
    | { step: "idle" }
    | { step: "unsupported"; reason: Exclude<TelegramImportAvailability, "available"> }
    | { step: "starting" }
    /** Signing in: the dialog offers the phone number or a QR code. */
    | { step: "phone"; pending: boolean; error?: TelegramImportError }
    | { step: "qr"; url?: string; error?: TelegramImportError }
    | {
          step: "code";
          /** How Telegram sent the code: "app", "sms", "call", "flashCall", "missedCall", "email", "fragment" or "other". */
          via: string;
          length?: number;
          pending: boolean;
          error?: TelegramImportError;
      }
    | { step: "password"; hint?: string; pending: boolean; error?: TelegramImportError }
    | { step: "loading" }
    | { step: "choosing"; library: TelegramLibrary; error?: TelegramImportError }
    | { step: "downloading"; done: number; total: number; bytes: number; totalBytes: number }
    | { step: "importing"; done: number; total: number }
    | { step: "done"; result: TelegramImportResult }
    | { step: "error"; error: TelegramImportError };
