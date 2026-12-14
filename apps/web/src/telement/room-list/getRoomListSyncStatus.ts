/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { SyncState } from "matrix-js-sdk/src/matrix";
import { type RoomListSyncStatus } from "@element-hq/web-shared-components";

/**
 * What the room list header says in place of its title, as Telegram's chat list does: "Updating…" while the rooms come
 * from the last session's cache before the first sync finishes (Prepared), while the client checks whether the server
 * is reachable after a failed sync (Reconnecting) and while it catches up once the server is reachable again
 * (Catchup); "Waiting for network…" while syncs keep failing or the server can't be reached (Error).
 * @returns undefined once the room list is up to date
 */
export function getRoomListSyncStatus(syncState: SyncState | null): RoomListSyncStatus | undefined {
    switch (syncState) {
        case SyncState.Prepared:
        case SyncState.Reconnecting:
        case SyncState.Catchup:
            return "updating";
        case SyncState.Error:
            return "waiting_for_network";
        default:
            return undefined;
    }
}
