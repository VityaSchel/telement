/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { omit } from "lodash";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";
import type { ImageInfo } from "matrix-js-sdk/src/types";

import type { PackImage } from "./parseImagePack";
import type { ImagePack } from "./ImagePackStore";

/**
 * The stickers the user sent last, newest first, synced to their other devices.
 */
export const RECENT_STICKERS_EVENT_TYPE = "dev.hloth.telement.recent_stickers";

/**
 * The stickers the user marked as favorites, newest first, synced to their other devices.
 */
export const FAVORITE_STICKERS_EVENT_TYPE = "dev.hloth.telement.favorite_stickers";

/** As many recent stickers as Telegram's panel shows. */
export const MAX_RECENT_STICKERS = 20;

/** Favorites kept; Telegram keeps 5 without Premium. */
export const MAX_FAVORITE_STICKERS = 20;

/**
 * The pack a sticker came from: its room, its state key and the sticker's shortcode in it.
 */
export interface StickerSource {
    room_id: string;
    state_key: string;
    shortcode: string;
}

/**
 * A sticker kept on its own, as in the recent and favorite lists: the whole image, so that it stays usable after its
 * pack is gone, and where it came from.
 */
export interface StickerEntry {
    url: string;
    body: string;
    info: ImageInfo;
    source?: StickerSource;
    /** Where a favorite was imported from, such as Telegram's document, so that a later import can tell it. */
    origin?: string;
}

interface StickerListContent {
    stickers?: StickerEntry[];
    [key: string]: unknown;
}

declare module "matrix-js-sdk/src/types" {
    export interface AccountDataEvents {
        [RECENT_STICKERS_EVENT_TYPE]: StickerListContent;
        [FAVORITE_STICKERS_EVENT_TYPE]: StickerListContent;
    }
}

type StickerListType = typeof RECENT_STICKERS_EVENT_TYPE | typeof FAVORITE_STICKERS_EVENT_TYPE;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readSource(value: unknown): StickerSource | undefined {
    if (!isRecord(value)) return undefined;
    const { room_id: roomId, state_key: stateKey, shortcode } = value;
    if (typeof roomId !== "string" || typeof stateKey !== "string" || typeof shortcode !== "string") return undefined;
    return { room_id: roomId, state_key: stateKey, shortcode };
}

function readEntry(value: unknown): StickerEntry | null {
    if (!isRecord(value) || typeof value.url !== "string" || !value.url.startsWith("mxc://")) return null;
    const source = readSource(value.source);
    return {
        url: value.url,
        body: typeof value.body === "string" ? value.body : "",
        info: isRecord(value.info) ? value.info : {},
        ...(source ? { source } : {}),
        ...(typeof value.origin === "string" ? { origin: value.origin } : {}),
    };
}

function readList(client: MatrixClient, type: StickerListType): StickerEntry[] {
    const stickers = client.getAccountData(type)?.getContent().stickers;
    return Array.isArray(stickers)
        ? stickers.map(readEntry).filter((entry): entry is StickerEntry => entry !== null)
        : [];
}

/**
 * Writes a list from the newest synced one, keeping the other keys of its account data.
 */
async function writeList(
    client: MatrixClient,
    type: StickerListType,
    change: (stickers: StickerEntry[]) => StickerEntry[],
): Promise<void> {
    const content = client.getAccountData(type)?.getContent() ?? {};
    await client.setAccountData(type, { ...content, stickers: change(readList(client, type)) });
}

/**
 * A pack's sticker as kept on its own. Its text is its body, else its shortcode, as the spec says to send it.
 */
export function stickerEntry(image: PackImage, pack?: Pick<ImagePack, "roomId" | "stateKey">): StickerEntry {
    return {
        url: image.url,
        body: image.body ?? image.shortcode,
        info: image.info,
        ...(pack?.roomId !== undefined && pack.stateKey !== undefined
            ? { source: { room_id: pack.roomId, state_key: pack.stateKey, shortcode: image.shortcode } }
            : {}),
    };
}

/**
 * A sent sticker as kept on its own, from its `m.sticker` content, so that it can be made a favorite.
 */
export function stickerEntryFromContent(content: unknown): StickerEntry | null {
    const entry = readEntry(content);
    // Only an import says where a favorite is from, not whoever sent the sticker
    return entry && omit(entry, "origin");
}

/**
 * The stickers the user sent last, newest first.
 */
export function getRecentStickers(client: MatrixClient): StickerEntry[] {
    return readList(client, RECENT_STICKERS_EVENT_TYPE).slice(0, MAX_RECENT_STICKERS);
}

/**
 * Puts a sticker first among the recent ones, once, keeping {@link MAX_RECENT_STICKERS}.
 */
export function addRecentSticker(client: MatrixClient, sticker: StickerEntry): Promise<void> {
    return writeList(client, RECENT_STICKERS_EVENT_TYPE, (stickers) =>
        [sticker, ...stickers.filter((entry) => entry.url !== sticker.url)].slice(0, MAX_RECENT_STICKERS),
    );
}

/**
 * Removes a sticker, by its image, from the recent ones.
 */
export function removeRecentSticker(client: MatrixClient, url: string): Promise<void> {
    return writeList(client, RECENT_STICKERS_EVENT_TYPE, (stickers) => stickers.filter((entry) => entry.url !== url));
}

/**
 * Empties the recent stickers.
 */
export function clearRecentStickers(client: MatrixClient): Promise<void> {
    return writeList(client, RECENT_STICKERS_EVENT_TYPE, () => []);
}

/**
 * The user's favorite stickers, newest first.
 */
export function getFavoriteStickers(client: MatrixClient): StickerEntry[] {
    return readList(client, FAVORITE_STICKERS_EVENT_TYPE).slice(0, MAX_FAVORITE_STICKERS);
}

/**
 * Whether a sticker, by its image, is among the favorites.
 */
export function isFavoriteSticker(client: MatrixClient, url: string): boolean {
    return getFavoriteStickers(client).some((entry) => entry.url === url);
}

/**
 * Adds a sticker first among the favorites. At {@link MAX_FAVORITE_STICKERS} the oldest makes room, and is returned,
 * so the user can be told, as Telegram does.
 */
export async function addFavoriteSticker(
    client: MatrixClient,
    sticker: StickerEntry,
): Promise<StickerEntry | undefined> {
    if (isFavoriteSticker(client, sticker.url)) return undefined;
    let replaced: StickerEntry | undefined;
    await writeList(client, FAVORITE_STICKERS_EVENT_TYPE, (stickers) => {
        const kept = stickers.slice(0, MAX_FAVORITE_STICKERS - 1);
        replaced = stickers[MAX_FAVORITE_STICKERS - 1];
        return [sticker, ...kept];
    });
    return replaced;
}

/**
 * Adds imported stickers to the favorites, the newest first, after those the user already has, which keep their places:
 * none makes room for an import. One whose image is a favorite already only gets its origin.
 *
 * @returns how many were added, and how many left out, as the favorites hold {@link MAX_FAVORITE_STICKERS}
 */
export async function importFavoriteStickers(
    client: MatrixClient,
    imported: StickerEntry[],
): Promise<{ added: number; leftOut: number }> {
    const result = { added: 0, leftOut: 0 };
    await writeList(client, FAVORITE_STICKERS_EVENT_TYPE, (stickers) => {
        const origins = new Map(imported.map((entry) => [entry.url, entry.origin]));
        const kept = stickers.map((entry) =>
            origins.has(entry.url) ? { ...entry, origin: origins.get(entry.url) } : entry,
        );
        const urls = new Set(stickers.map((entry) => entry.url));
        const wanted = imported.filter((entry) => !urls.has(entry.url) && urls.add(entry.url));
        const added = wanted.slice(0, Math.max(MAX_FAVORITE_STICKERS - kept.length, 0));
        result.added = added.length;
        result.leftOut = wanted.length - added.length;
        return [...kept, ...added];
    });
    return result;
}

/**
 * The origins of the user's imported favorites (see {@link StickerEntry.origin}), which a later import skips.
 */
export function favoriteStickerOrigins(client: MatrixClient): Set<string> {
    return new Set(getFavoriteStickers(client).flatMap(({ origin }) => (origin ? [origin] : [])));
}

/**
 * Points the recent and favorite stickers from a pack at the pack's new place, after it moved to be shared, so that
 * stickers sent from them name it.
 */
export async function moveStickerSources(
    client: MatrixClient,
    from: { roomId: string; stateKey: string },
    to: { roomId: string; stateKey: string },
): Promise<void> {
    const moved = (entry: StickerEntry): StickerEntry =>
        entry.source?.room_id === from.roomId && entry.source.state_key === from.stateKey
            ? { ...entry, source: { ...entry.source, room_id: to.roomId, state_key: to.stateKey } }
            : entry;
    for (const type of [RECENT_STICKERS_EVENT_TYPE, FAVORITE_STICKERS_EVENT_TYPE] as const) {
        const stickers = readList(client, type);
        if (stickers.some((entry) => moved(entry) !== entry)) await writeList(client, type, (list) => list.map(moved));
    }
}

/**
 * Removes a sticker, by its image, from the favorites.
 */
export function removeFavoriteSticker(client: MatrixClient, url: string): Promise<void> {
    return writeList(client, FAVORITE_STICKERS_EVENT_TYPE, (stickers) => stickers.filter((entry) => entry.url !== url));
}
