/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { Room } from "matrix-js-sdk/src/matrix";

import { calculateRoomVia } from "../../utils/permalinks/Permalinks";

/** How many servers a pack reference or link names to join its room through, as a permalink does. */
const MAX_VIA_SERVERS = 3;

/**
 * The servers to join a pack's room through, as a permalink names them.
 */
export function packRoomVia(room: Room): string[] {
    return calculateRoomVia(room).slice(0, MAX_VIA_SERVERS);
}
