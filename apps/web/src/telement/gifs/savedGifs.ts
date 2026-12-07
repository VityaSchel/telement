/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MatrixClient } from "matrix-js-sdk/src/matrix";
import type { ImageInfo } from "matrix-js-sdk/src/types";

/**
 * The user's GIFs, newest first, synced to their other devices.
 */
export const SAVED_GIFS_EVENT_TYPE = "dev.hloth.telement.saved_gifs";

/**
 * GIFs kept, as many as Telegram keeps with Premium (25 without), so that a Telegram import fits. At about 300 bytes a
 * GIF, the list stays near 60 KB of account data.
 */
export const MAX_SAVED_GIFS = 200;

/**
 * One of the user's GIFs: an unencrypted copy on their homeserver with the info its `m.image` had, so that it shows and
 * is sent again without GIPHY. No GIPHY URL is kept, as GIPHY's terms forbid storing them.
 */
export interface SavedGif {
    url: string;
    body: string;
    info: ImageInfo;
    /** For a GIF imported from Telegram, `sha256:` and the hash of Telegram's file, which tells it on a later import. */
    source?: string;
}

/** A GIF's media as a message carries it: its URL when it isn't encrypted, and its info. */
export interface GifMedia {
    url?: string;
    info?: ImageInfo;
}

interface SavedGifsContent {
    gifs?: SavedGif[];
    [key: string]: unknown;
}

declare module "matrix-js-sdk/src/types" {
    export interface AccountDataEvents {
        [SAVED_GIFS_EVENT_TYPE]: SavedGifsContent;
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readGif(value: unknown): SavedGif | null {
    if (!isRecord(value) || typeof value.url !== "string" || !value.url.startsWith("mxc://")) return null;
    const gif: SavedGif = {
        url: value.url,
        body: typeof value.body === "string" ? value.body : "",
        info: isRecord(value.info) ? value.info : {},
    };
    if (typeof value.source === "string") gif.source = value.source;
    return gif;
}

function readList(client: MatrixClient): SavedGif[] {
    const gifs = client.getAccountData(SAVED_GIFS_EVENT_TYPE)?.getContent().gifs;
    return Array.isArray(gifs) ? gifs.map(readGif).filter((gif): gif is SavedGif => gif !== null) : [];
}

/**
 * Whether two copies are the same GIF: the same upload, or the same file uploaded again, by its type, size and
 * dimensions. A GIF from an encrypted chat has another URL than its copy here, and the same GIF sent twice is uploaded
 * twice.
 */
function isSameGif(gif: SavedGif, media: GifMedia): boolean {
    if (media.url !== undefined && gif.url === media.url) return true;
    const info = media.info;
    if (info?.size === undefined || info.w === undefined || info.h === undefined) return false;
    return (
        gif.info.size === info.size &&
        gif.info.w === info.w &&
        gif.info.h === info.h &&
        gif.info.mimetype === info.mimetype
    );
}

/**
 * Writes the list from the newest synced one, keeping the other keys of its account data.
 */
async function writeList(client: MatrixClient, change: (gifs: SavedGif[]) => SavedGif[]): Promise<void> {
    const content = client.getAccountData(SAVED_GIFS_EVENT_TYPE)?.getContent() ?? {};
    await client.setAccountData(SAVED_GIFS_EVENT_TYPE, { ...content, gifs: change(readList(client)) });
}

/**
 * The user's GIFs, newest first.
 */
export function getSavedGifs(client: MatrixClient): SavedGif[] {
    return readList(client).slice(0, MAX_SAVED_GIFS);
}

/**
 * The user's copy of a GIF, if they have one.
 */
export function findSavedGif(client: MatrixClient, media: GifMedia): SavedGif | undefined {
    return getSavedGifs(client).find((gif) => isSameGif(gif, media));
}

/**
 * Puts a GIF first among the user's GIFs, in place of any copy of it they had. At {@link MAX_SAVED_GIFS} the oldest
 * makes room, and is returned, so the user can be told.
 */
export async function addSavedGif(client: MatrixClient, gif: SavedGif): Promise<SavedGif | undefined> {
    let replaced: SavedGif | undefined;
    await writeList(client, (gifs) => {
        const others = gifs.filter((kept) => !isSameGif(kept, gif));
        replaced = others[MAX_SAVED_GIFS - 1];
        return [gif, ...others.slice(0, MAX_SAVED_GIFS - 1)];
    });
    return replaced;
}

/**
 * Puts GIFs first among the user's GIFs, in their order, in place of any copies of them they had, in one write. At
 * {@link MAX_SAVED_GIFS} the oldest make room.
 */
export async function addSavedGifs(client: MatrixClient, added: SavedGif[]): Promise<void> {
    if (added.length === 0) return;
    await writeList(client, (gifs) => {
        const others = gifs.filter((kept) => !added.some((gif) => isSameGif(kept, gif)));
        return [...added, ...others].slice(0, MAX_SAVED_GIFS);
    });
}

/**
 * The sources of the user's GIFs imported from Telegram, which a later import skips.
 */
export function savedGifSources(client: MatrixClient): Set<string> {
    return new Set(readList(client).flatMap((gif) => (gif.source ? [gif.source] : [])));
}

/**
 * Removes every copy of a GIF from the user's GIFs.
 */
export function removeSavedGif(client: MatrixClient, media: GifMedia): Promise<void> {
    return writeList(client, (gifs) => gifs.filter((gif) => !isSameGif(gif, media)));
}
