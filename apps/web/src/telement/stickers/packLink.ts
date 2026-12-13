/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import MatrixToPermalinkConstructor from "../../utils/permalinks/MatrixToPermalinkConstructor";
import { PACK_SNAPSHOT_FIELD } from "./imagePackEvents";

/**
 * The query parameter of a pack link that names the pack's snapshot. Other clients ignore it and open the pack's room.
 */
export const PACK_LINK_SNAPSHOT_PARAM = PACK_SNAPSHOT_FIELD;

/**
 * A link to a shared pack: its room, the servers to join it through, and its snapshot, which Telement opens the pack
 * from without joining the room.
 */
export interface PackLink {
    roomId: string;
    via: string[];
    snapshot: string;
}

/**
 * A matrix.to link to a shared pack's room, naming its snapshot.
 */
export function buildPackLink({ roomId, via, snapshot }: PackLink): string {
    const link = new MatrixToPermalinkConstructor().forRoom(roomId, via);
    return `${link}${via.length ? "&" : "?"}${PACK_LINK_SNAPSHOT_PARAM}=${encodeURIComponent(snapshot)}`;
}

/**
 * The snapshot a pack link names, read from its query, if it names one.
 */
export function readPackLinkSnapshot(query: URLSearchParams | Record<string, unknown> | undefined): string | undefined {
    const value =
        query instanceof URLSearchParams ? query.get(PACK_LINK_SNAPSHOT_PARAM) : query?.[PACK_LINK_SNAPSHOT_PARAM];
    return typeof value === "string" && value.startsWith("mxc://") ? value : undefined;
}

/**
 * Reads a matrix.to link to a shared pack, or null for any other link, such as one to a room without a snapshot.
 */
export function parsePackLink(url: string): PackLink | null {
    let parts;
    try {
        parts = new MatrixToPermalinkConstructor().parsePermalink(decodeURIComponent(url));
    } catch {
        return null;
    }
    const roomId = parts.roomIdOrAlias;
    if (!roomId?.startsWith("!") || parts.eventId) return null;
    const query = url.indexOf("?", url.indexOf("#"));
    const snapshot = query >= 0 ? readPackLinkSnapshot(new URLSearchParams(url.slice(query + 1))) : undefined;
    return snapshot ? { roomId, via: parts.viaServers ?? [], snapshot } : null;
}
