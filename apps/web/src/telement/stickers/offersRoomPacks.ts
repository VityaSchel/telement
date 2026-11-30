/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { Room } from "matrix-js-sdk/src/matrix";

import DMRoomMap from "../../utils/DMRoomMap";

/**
 * Whether a room's settings offer its own sticker packs, with who may change them: group rooms do, while direct
 * messages and spaces don't.
 */
export function offersRoomPacks(room: Room): boolean {
    return !room.isSpaceRoom() && !DMRoomMap.shared().getUserIdForRoomId(room.roomId);
}
