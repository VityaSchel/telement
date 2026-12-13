/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { EventType, JoinRule, KnownMembership, type MatrixClient, type Room } from "matrix-js-sdk/src/matrix";

import { SHARED_PACK_ROOM_FIELD } from "./imagePackEvents";

/** The join rules under which MSC4459 lets a sticker name its pack: rooms anyone may find their way into. */
const REFERENCEABLE_JOIN_RULES: string[] = [JoinRule.Public, JoinRule.Knock, JoinRule.KnockRestricted];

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

/**
 * Whether a room is one Telement made to share a single pack, as opposed to the user's private pack room.
 */
export function isSharedPackRoom(room: Room | null | undefined): boolean {
    return room?.currentState.getStateEvents(EventType.RoomCreate, "")?.getContent()[SHARED_PACK_ROOM_FIELD] === true;
}

/**
 * Whether a sticker may name a pack in this room (MSC4459): only a public or knockable room, as naming a private one,
 * such as the user's own pack room, would tell others of a room they can't join.
 */
export function isReferenceablePackRoom(room: Room): boolean {
    return REFERENCEABLE_JOIN_RULES.includes(room.getJoinRule());
}

function createdAt(room: Room): number {
    return room.currentState.getStateEvents(EventType.RoomCreate, "")?.getTs() ?? 0;
}

/**
 * The user's own pack rooms: the image pack rooms they created and are in, the oldest first, those made to share one
 * pack too. There is normally one;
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
