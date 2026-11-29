/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { EventType, KnownMembership, type MatrixClient, type Room } from "matrix-js-sdk/src/matrix";

/**
 * MSC4476's room type for rooms that hold image packs. A room's type never changes, so the unstable type Telement
 * creates its pack room with stays readable after the stable one arrives.
 */
export const ImagePackRoomType = {
    Stable: "m.image_pack",
    Unstable: "com.beeper.image_pack",
} as const;

/**
 * Whether a room is an image pack room (MSC4476), such as the user's own pack room. Telement keeps these out of the
 * chat list and the room pickers.
 */
export function isImagePackRoom(room: Room | null | undefined): boolean {
    const type = room?.getType();
    return type === ImagePackRoomType.Stable || type === ImagePackRoomType.Unstable;
}

function createdAt(room: Room): number {
    return room.currentState.getStateEvents(EventType.RoomCreate, "")?.getTs() ?? 0;
}

/**
 * The user's own pack rooms: the image pack rooms they created and are in, the oldest first. There is normally one;
 * two devices creating one at the same moment make two, and Telement then reads both and adds new packs to the
 * oldest.
 */
export function findOwnPackRooms(client: MatrixClient): Room[] {
    const me = client.getSafeUserId();
    return client
        .getRooms()
        .filter(
            (room) =>
                room.getMyMembership() === KnownMembership.Join && isImagePackRoom(room) && room.getCreator() === me,
        )
        .sort((a, b) => createdAt(a) - createdAt(b));
}
