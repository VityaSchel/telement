/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MatrixClient } from "matrix-js-sdk/src/matrix";
import type { AccountDataEvents, ImageInfo } from "matrix-js-sdk/src/types";

import { isRecord, mxcUrl } from "../json";

/**
 * An image kept in a list in the user's account data, such as a saved GIF or a favorite sticker: its upload, its text
 * and the info its event had.
 */
export interface MediaEntry {
    url: string;
    body: string;
    info: ImageInfo;
}

/**
 * The image an item of such a list keeps, or null when it has no `mxc://` URL.
 */
export function readMediaEntry(value: Record<string, unknown>): MediaEntry | null {
    const url = mxcUrl(value.url);
    if (!url) return null;
    return {
        url,
        body: typeof value.body === "string" ? value.body : "",
        info: isRecord(value.info) ? value.info : {},
    };
}

/**
 * The items of the list under a key of the user's account data, leaving out those `readItem` can't read.
 */
export function readAccountDataList<T>(
    client: MatrixClient,
    type: keyof AccountDataEvents,
    key: string,
    readItem: (value: unknown) => T | null,
): T[] {
    const items = client.getAccountData(type)?.getContent()[key];
    return Array.isArray(items) ? items.map(readItem).filter((item): item is T => item !== null) : [];
}

/**
 * Writes such a list from the newest synced one, keeping the other keys of its account data.
 */
export async function writeAccountDataList<K extends keyof AccountDataEvents, T>(
    client: MatrixClient,
    type: K,
    key: string,
    readItem: (value: unknown) => T | null,
    change: (items: T[]) => T[],
): Promise<void> {
    const content = client.getAccountData(type)?.getContent() ?? {};
    const items = change(readAccountDataList(client, type, key, readItem));
    // The key is the caller's, so the content's declared type can't name it
    await client.setAccountData(type, { ...content, [key]: items } as AccountDataEvents[K]);
}
