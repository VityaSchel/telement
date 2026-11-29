/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MatrixClient } from "matrix-js-sdk/src/matrix";

import { ImagePackRoomsEventType, type ImagePackRoomsEntry, PACK_ORDER_FIELD } from "./imagePackEvents";

/**
 * The packs a user enabled in every room: room ID → pack state key → what the account data keeps for the pack.
 */
export type EnabledRooms = Record<string, Record<string, ImagePackRoomsEntry>>;

/**
 * A pack the user enabled in every room.
 */
export interface EnabledPackRef {
    roomId: string;
    stateKey: string;
    /** Its position among the enabled packs (MSC4377), if it has one. */
    order?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function roomsOf(content: unknown): EnabledRooms {
    const rooms: EnabledRooms = {};
    if (!isRecord(content) || !isRecord(content.rooms)) return rooms;
    for (const [roomId, packs] of Object.entries(content.rooms)) {
        if (!isRecord(packs)) continue;
        rooms[roomId] = {};
        for (const [stateKey, entry] of Object.entries(packs)) {
            rooms[roomId][stateKey] = isRecord(entry) ? entry : {};
        }
    }
    return rooms;
}

/**
 * The packs enabled under either account data name, merged, as unstable-only clients such as Cinny write only
 * theirs. Where both name the same pack, their entries are merged, the stable one's keys winning.
 */
export function readEnabledRooms(client: MatrixClient): EnabledRooms {
    const merged: EnabledRooms = {};
    for (const type of [ImagePackRoomsEventType.Unstable, ImagePackRoomsEventType.Stable]) {
        for (const [roomId, packs] of Object.entries(roomsOf(client.getAccountData(type)?.getContent()))) {
            merged[roomId] ??= {};
            for (const [stateKey, entry] of Object.entries(packs)) {
                merged[roomId][stateKey] = { ...merged[roomId][stateKey], ...entry };
            }
        }
    }
    return merged;
}

/**
 * Each enabled pack. A room listed without packs is skipped: MSC2545 once read it as "every pack of the room", which
 * the spec dropped.
 */
export function enabledPackRefs(rooms: EnabledRooms): EnabledPackRef[] {
    return Object.entries(rooms).flatMap(([roomId, packs]) =>
        Object.entries(packs).map(([stateKey, entry]) => {
            const order = entry[PACK_ORDER_FIELD];
            return { roomId, stateKey, order: typeof order === "string" ? order : undefined };
        }),
    );
}
