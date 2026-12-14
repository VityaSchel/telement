/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { vi } from "vitest";
import {
    ClientEvent,
    EventType,
    KnownMembership,
    type MatrixClient,
    MatrixEvent,
    type Membership,
    Room,
    RoomEvent,
    RoomStateEvent,
} from "matrix-js-sdk/src/matrix";
import { stubClient } from "test-utils";

import { ImagePackEventType } from "../imagePackEvents";
import { ImagePackRoomType } from "../imagePackRoom";

export const ME = "@me:example.org";

/**
 * A stub client whose rooms and account data the sticker tests set, and which tells of their changes as the real one
 * does.
 */
export interface StickerTestClient {
    client: MatrixClient;
    rooms: Map<string, Room>;
    accountData: Map<string, MatrixEvent>;
}

export function setUpStickerTestClient(): StickerTestClient {
    const client = stubClient();
    const rooms = new Map<string, Room>();
    const accountData = new Map<string, MatrixEvent>();
    vi.mocked(client.getUserId).mockReturnValue(ME);
    vi.mocked(client.getSafeUserId).mockReturnValue(ME);
    vi.mocked(client.getRoom).mockImplementation((roomId) => rooms.get(roomId!) ?? null);
    vi.mocked(client.getRooms).mockImplementation(() => [...rooms.values()]);
    vi.mocked(client.getAccountData).mockImplementation((type) => accountData.get(type));
    return { client, rooms, accountData };
}

let eventCount = 0;

/**
 * A state event, numbered so that each is newer than the last unless `ts` says otherwise.
 */
export function stateEvent(
    roomId: string,
    type: string,
    stateKey: string,
    content: object,
    { ts, sender = ME }: { ts?: number; sender?: string } = {},
): MatrixEvent {
    eventCount++;
    return new MatrixEvent({
        type,
        state_key: stateKey,
        content,
        room_id: roomId,
        sender,
        origin_server_ts: ts ?? eventCount,
        event_id: `$state${eventCount}`,
    });
}

/**
 * A pack's state event, the stable copy unless `type` says otherwise.
 */
export function packEvent(
    roomId: string,
    stateKey: string,
    content: object,
    options: { ts?: number; type?: string; sender?: string } = {},
): MatrixEvent {
    return stateEvent(roomId, options.type ?? ImagePackEventType.Stable, stateKey, content, options);
}

export interface TestRoomOptions {
    type?: string;
    creator?: string;
    membership?: Membership;
    name?: string;
    /** The room's join rule; none by default, which reads as invite-only. */
    joinRule?: string;
    /** More of the room's creation content. */
    createContent?: object;
    state?: MatrixEvent[];
}

/**
 * A room of the stub client, joined unless `membership` says otherwise.
 */
export function makeRoom(
    { client, rooms }: StickerTestClient,
    roomId: string,
    {
        type,
        creator = ME,
        membership = KnownMembership.Join,
        name,
        joinRule,
        createContent,
        state = [],
    }: TestRoomOptions = {},
): Room {
    const room = new Room(roomId, client, ME);
    room.currentState.setStateEvents([
        stateEvent(
            roomId,
            EventType.RoomCreate,
            "",
            { room_version: "11", ...(type ? { type } : {}), ...createContent },
            { sender: creator },
        ),
        ...(name ? [stateEvent(roomId, EventType.RoomName, "", { name })] : []),
        ...(joinRule ? [stateEvent(roomId, EventType.RoomJoinRules, "", { join_rule: joinRule })] : []),
        ...state,
    ]);
    room.recalculate();
    room.updateMyMembership(membership);
    rooms.set(roomId, room);
    return room;
}

/**
 * The user's pack room, joined and at power level 100, with these packs.
 */
export function packRoom(test: StickerTestClient, roomId: string, packs: MatrixEvent[] = []): Room {
    return makeRoom(test, roomId, {
        type: ImagePackRoomType.Unstable,
        state: [
            stateEvent(roomId, EventType.RoomMember, ME, { membership: "join" }),
            stateEvent(roomId, EventType.RoomPowerLevels, "", { users: { [ME]: 100 } }),
            ...packs,
        ],
    });
}

/**
 * The state keys of the packs deleted, by the empty content written under the stable name.
 */
export function deletedPacks({ client }: StickerTestClient): string[] {
    return vi
        .mocked(client.sendStateEvent)
        .mock.calls.filter(
            ([, type, content]) => type === ImagePackEventType.Stable && Object.keys(content).length === 0,
        )
        .map(([, , , stateKey]) => stateKey!);
}

/**
 * Sets a room's state and tells of each event as the client does.
 */
export function updateRoomState({ client }: StickerTestClient, room: Room, events: MatrixEvent[]): void {
    room.currentState.setStateEvents(events);
    room.recalculate();
    for (const event of events) client.emit(RoomStateEvent.Events, event, room.currentState, null);
}

/**
 * Changes the user's membership of a room and tells of it as the client does.
 */
export function updateMembership({ client }: StickerTestClient, room: Room, membership: Membership): void {
    const previous = room.getMyMembership();
    room.updateMyMembership(membership);
    client.emit(RoomEvent.MyMembership, room, membership, previous);
}

/**
 * Sets account data and tells of it as the client does.
 */
export function setAccountData({ client, accountData }: StickerTestClient, type: string, content: object): MatrixEvent {
    const event = new MatrixEvent({ type, content });
    const previous = accountData.get(type);
    accountData.set(type, event);
    client.emit(ClientEvent.AccountData, event, previous);
    return event;
}

/**
 * Makes the client keep the account data written to it, as the server sends it back (see {@link setAccountData}).
 */
export function persistAccountData(test: StickerTestClient): void {
    vi.mocked(test.client.setAccountData).mockImplementation(async (type, content) => {
        setAccountData(test, type, content);
        return {};
    });
}
