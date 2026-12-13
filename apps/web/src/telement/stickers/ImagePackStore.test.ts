/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClientEvent, EventType, KnownMembership, type Room, RoomEvent } from "matrix-js-sdk/src/matrix";

import { ImagePackEventType, ImagePackRoomsEventType, LEGACY_USER_PACK_EVENT_TYPE } from "./imagePackEvents";
import { ImagePackRoomType } from "./imagePackRoom";
import {
    type ImagePack,
    ImagePackSource,
    ImagePackStore,
    ImagePackStoreEvent,
    imagePackKey,
    StickerPackStatus,
} from "./ImagePackStore";
import {
    makeRoom,
    ME,
    packEvent,
    setAccountData,
    setUpStickerTestClient,
    stateEvent,
    type StickerTestClient,
    updateMembership,
    updateRoomState,
} from "./__mocks__/stickerTestClient";

const stickerPack = (name: string | undefined, ...shortcodes: string[]): object => ({
    images: Object.fromEntries(shortcodes.map((shortcode) => [shortcode, { url: `mxc://example.org/${shortcode}` }])),
    pack: { ...(name ? { display_name: name } : {}), usage: ["sticker"] },
});

const names = (packs: Array<ImagePack | undefined>): Array<string | undefined> => packs.map((pack) => pack?.name);

describe("ImagePackStore", () => {
    let test: StickerTestClient;
    let store: ImagePackStore;

    const roomWithPacks = (roomId: string, packs: Record<string, object>, name?: string): Room =>
        makeRoom(test, roomId, {
            name,
            state: Object.entries(packs).map(([stateKey, content]) => packEvent(roomId, stateKey, content)),
        });

    const enable = (rooms: Record<string, string[]>, type: string = ImagePackRoomsEventType.Stable): void => {
        setAccountData(test, type, {
            rooms: Object.fromEntries(
                Object.entries(rooms).map(([roomId, keys]) => [
                    roomId,
                    Object.fromEntries(keys.map((key) => [key, {}])),
                ]),
            ),
        });
    };

    beforeEach(() => {
        test = setUpStickerTestClient();
        store = ImagePackStore.of(test.client);
    });

    afterEach(() => {
        store.destroy();
    });

    it("is one store per client", () => {
        expect(ImagePackStore.of(test.client)).toBe(store);
    });

    describe("enabled packs", () => {
        it("reads packs enabled under either name, each once", () => {
            roomWithPacks("!a:example.org", { cats: stickerPack("Cats", "cat"), dogs: stickerPack("Dogs", "dog") });
            roomWithPacks("!b:example.org", { birds: stickerPack("Birds", "bird") });
            enable({ "!a:example.org": ["cats"] }, ImagePackRoomsEventType.Stable);
            enable(
                { "!a:example.org": ["cats", "dogs"], "!b:example.org": ["birds"] },
                ImagePackRoomsEventType.Unstable,
            );

            const packs = store.getStickerPacks();

            expect(names(packs)).toEqual(["Birds", "Cats", "Dogs"]);
            expect(packs.every((pack) => pack.source === ImagePackSource.Enabled)).toBe(true);
            expect(packs[1]).toMatchObject({ roomId: "!a:example.org", stateKey: "cats", own: false });
            expect(packs[1].key).toBe(imagePackKey("!a:example.org", "cats"));
        });

        it("ignores a room enabled without packs, which no longer means all of them", () => {
            roomWithPacks("!a:example.org", { cats: stickerPack("Cats", "cat") });
            setAccountData(test, ImagePackRoomsEventType.Unstable, { rooms: { "!a:example.org": {} } });

            expect(store.getStickerPacks()).toEqual([]);
            expect(store.getEnabledPacks()).toEqual([]);
        });

        it("lists packs in rooms the user isn't in as unreadable, and offers none of their stickers", () => {
            roomWithPacks("!a:example.org", { cats: stickerPack("Cats", "cat") });
            makeRoom(test, "!left:example.org", {
                membership: KnownMembership.Leave,
                state: [packEvent("!left:example.org", "old", stickerPack("Old", "old"))],
            });
            enable({ "!a:example.org": ["cats"], "!left:example.org": ["old"], "!unknown:example.org": ["x"] });

            expect(store.getEnabledPacks().map(({ roomId, stateKey, pack }) => [roomId, stateKey, pack?.name])).toEqual(
                [
                    ["!a:example.org", "cats", "Cats"],
                    ["!left:example.org", "old", undefined],
                    ["!unknown:example.org", "x", undefined],
                ],
            );
            expect(names(store.getStickerPacks())).toEqual(["Cats"]);
        });

        it("orders enabled packs by MSC4377's order, then by name", () => {
            roomWithPacks("!a:example.org", {
                a: stickerPack("Alpha", "a"),
                b: stickerPack("Beta", "b"),
                c: stickerPack("Gamma", "c"),
                d: stickerPack("Delta", "d"),
            });
            setAccountData(test, ImagePackRoomsEventType.Stable, {
                rooms: {
                    "!a:example.org": {
                        a: {},
                        b: { "com.enovale.msc4377.order": "b" },
                        c: { "com.enovale.msc4377.order": "a" },
                        d: {},
                    },
                },
            });

            expect(names(store.getStickerPacks())).toEqual(["Gamma", "Beta", "Alpha", "Delta"]);
        });

        it("tells of enabling and disabling, and of each update with a new version", () => {
            roomWithPacks("!a:example.org", { cats: stickerPack("Cats", "cat") });
            const onUpdate = vi.fn();
            store.on(ImagePackStoreEvent.Update, onUpdate);
            const version = store.version;

            enable({ "!a:example.org": ["cats"] });
            expect(names(store.getStickerPacks())).toEqual(["Cats"]);
            enable({});
            expect(store.getStickerPacks()).toEqual([]);

            expect(onUpdate).toHaveBeenCalledTimes(2);
            expect(store.version).toBe(version + 2);
            expect(store.isPackEnabled("!a:example.org", "cats")).toBe(false);
        });

        it("ignores account data that isn't about packs", () => {
            const onUpdate = vi.fn();
            store.on(ImagePackStoreEvent.Update, onUpdate);

            setAccountData(test, "m.direct", {});

            expect(onUpdate).not.toHaveBeenCalled();
        });
    });

    describe("the room's packs", () => {
        it("offers the room's packs after the enabled ones, by name, each pack once", () => {
            roomWithPacks("!a:example.org", { cats: stickerPack("Cats", "cat") });
            roomWithPacks("!room:example.org", {
                zebras: stickerPack("Zebras", "zebra"),
                apes: stickerPack("Apes", "ape"),
                cats: stickerPack("Room cats", "cat"),
            });
            enable({ "!a:example.org": ["cats"], "!room:example.org": ["zebras"] });

            const packs = store.getStickerPacks("!room:example.org");

            expect(names(packs)).toEqual(["Cats", "Zebras", "Apes", "Room cats"]);
            expect(packs.map((pack) => pack.source)).toEqual([
                ImagePackSource.Enabled,
                ImagePackSource.Enabled,
                ImagePackSource.Room,
                ImagePackSource.Room,
            ]);
        });

        it("leaves out packs without stickers", () => {
            roomWithPacks("!room:example.org", {
                emotes: { images: { blob: { url: "mxc://example.org/blob" } }, pack: { usage: ["emoticon"] } },
                empty: { images: {}, pack: { display_name: "Empty" } },
                mixed: {
                    images: {
                        blob: { url: "mxc://example.org/blob", usage: ["emoticon"] },
                        cat: { url: "mxc://example.org/cat", usage: ["sticker"] },
                    },
                    pack: { display_name: "Mixed", usage: ["emoticon"] },
                },
            });

            const packs = store.getStickerPacks("!room:example.org");

            expect(names(packs)).toEqual(["Mixed"]);
            expect(packs[0].stickers.map((sticker) => sticker.shortcode)).toEqual(["cat"]);
        });

        it("names and pictures a pack after its room when it has no name or icon of its own", () => {
            const room = roomWithPacks("!room:example.org", { "": stickerPack(undefined, "cat", "dog") }, "Pets");

            expect(store.getStickerPacks(room.roomId)[0]).toMatchObject({
                name: "Pets",
                avatarUrl: "mxc://example.org/cat",
            });

            updateRoomState(test, room, [
                stateEvent(room.roomId, EventType.RoomAvatar, "", { url: "mxc://example.org/pets" }),
            ]);
            expect(store.getStickerPacks(room.roomId)[0].avatarUrl).toBe("mxc://example.org/pets");
        });

        it("pictures a pack whose first sticker is a video by its still, as a video can't be an icon", () => {
            const video = (still?: string): object => ({
                images: {
                    dance: {
                        url: "mxc://example.org/dance",
                        info: { mimetype: "video/webm", thumbnail_url: still },
                    },
                },
                pack: { display_name: "Dances" },
            });
            roomWithPacks("!room:example.org", { dances: video("mxc://example.org/dance-still") });
            roomWithPacks("!other:example.org", { dances: video() });

            expect(store.getStickerPacks("!room:example.org")[0].avatarUrl).toBe("mxc://example.org/dance-still");
            expect(store.getStickerPacks("!other:example.org")[0].avatarUrl).toBeUndefined();
        });

        it("reads the newer of a pack's two copies and follows its updates", () => {
            const roomId = "!room:example.org";
            const room = roomWithPacks(roomId, { cats: stickerPack("Cats", "cat") });
            const onUpdate = vi.fn();
            store.on(ImagePackStoreEvent.Update, onUpdate);

            updateRoomState(test, room, [
                packEvent(roomId, "cats", stickerPack("Cats from Cinny", "cat", "kitten"), {
                    type: ImagePackEventType.Unstable,
                }),
            ]);
            expect(store.getStickerPacks(roomId)[0].stickers).toHaveLength(2);
            expect(names(store.getStickerPacks(roomId))).toEqual(["Cats from Cinny"]);

            updateRoomState(test, room, [packEvent(roomId, "cats", {})]);
            expect(store.getStickerPacks(roomId)).toEqual([]);
            expect(onUpdate).toHaveBeenCalledTimes(2);
        });

        it("keeps a pack the same object until something it shows changes", () => {
            const room = roomWithPacks("!room:example.org", { cats: stickerPack("Cats", "cat") }, "Pets");
            const pack = store.getStickerPacks(room.roomId)[0];

            updateRoomState(test, room, [stateEvent(room.roomId, EventType.RoomTopic, "", { topic: "Pets" })]);
            expect(store.getStickerPacks(room.roomId)[0]).toBe(pack);

            updateRoomState(test, room, [packEvent(room.roomId, "cats", stickerPack("Cats", "cat", "kitten"))]);
            expect(store.getStickerPacks(room.roomId)[0]).not.toBe(pack);
        });

        it("tells of a name change only in rooms with packs", () => {
            const withPacks = roomWithPacks("!packs:example.org", { cats: stickerPack(undefined, "cat") }, "Pets");
            const withoutPacks = makeRoom(test, "!chat:example.org", { name: "Chat" });
            const onUpdate = vi.fn();
            store.on(ImagePackStoreEvent.Update, onUpdate);

            updateRoomState(test, withoutPacks, [
                stateEvent(withoutPacks.roomId, EventType.RoomName, "", { name: "Chat 2" }),
            ]);
            test.client.emit(RoomEvent.Name, withoutPacks);
            expect(onUpdate).not.toHaveBeenCalled();

            updateRoomState(test, withPacks, [
                stateEvent(withPacks.roomId, EventType.RoomName, "", { name: "Pets 2" }),
            ]);
            expect(onUpdate).toHaveBeenCalledTimes(1);
            expect(names(store.getStickerPacks(withPacks.roomId))).toEqual(["Pets 2"]);
        });
    });

    describe("space packs", () => {
        const parent = (roomId: string, spaceId: string, content: object = { canonical: true, via: ["example.org"] }) =>
            stateEvent(roomId, EventType.SpaceParent, spaceId, content);

        const space = (spaceId: string, parentId?: string): Room =>
            makeRoom(test, spaceId, {
                type: "m.space",
                state: [
                    packEvent(spaceId, "pack", stickerPack(`Pack of ${spaceId}`, "s")),
                    ...(parentId ? [parent(spaceId, parentId)] : []),
                ],
            });

        it("offers the packs of the canonical spaces up to three levels, after the room's", () => {
            space("!s1:example.org", "!s2:example.org");
            space("!s2:example.org", "!s3:example.org");
            space("!s3:example.org", "!s4:example.org");
            space("!s4:example.org");
            const room = makeRoom(test, "!room:example.org", {
                state: [
                    packEvent("!room:example.org", "own", stickerPack("Room's", "r")),
                    parent("!room:example.org", "!s1:example.org"),
                ],
            });

            const packs = store.getStickerPacks(room.roomId);

            expect(names(packs)).toEqual([
                "Room's",
                "Pack of !s1:example.org",
                "Pack of !s2:example.org",
                "Pack of !s3:example.org",
            ]);
            expect(packs.slice(1).every((pack) => pack.source === ImagePackSource.Space)).toBe(true);
        });

        it("stops at a cycle", () => {
            space("!s1:example.org", "!room:example.org");
            const room = makeRoom(test, "!room:example.org", {
                state: [parent("!room:example.org", "!s1:example.org")],
            });

            expect(names(store.getStickerPacks(room.roomId))).toEqual(["Pack of !s1:example.org"]);
        });

        it("follows only canonical parents with servers to join through, which the user is in", () => {
            space("!other:example.org");
            space("!noVia:example.org");
            makeRoom(test, "!a-notJoined:example.org", {
                type: "m.space",
                membership: KnownMembership.Leave,
                state: [packEvent("!a-notJoined:example.org", "pack", stickerPack("Not joined", "n"))],
            });
            space("!joined:example.org");
            const room = makeRoom(test, "!room:example.org", {
                state: [
                    parent("!room:example.org", "!other:example.org", { via: ["example.org"] }),
                    parent("!room:example.org", "!noVia:example.org", { canonical: true }),
                    parent("!room:example.org", "!a-notJoined:example.org"),
                    parent("!room:example.org", "!joined:example.org"),
                ],
            });

            expect(names(store.getStickerPacks(room.roomId))).toEqual(["Pack of !joined:example.org"]);
        });

        it("tells when a room's canonical space changes", () => {
            const room = makeRoom(test, "!room:example.org");
            space("!s1:example.org");
            const onUpdate = vi.fn();
            store.on(ImagePackStoreEvent.Update, onUpdate);

            updateRoomState(test, room, [parent(room.roomId, "!s1:example.org")]);

            expect(onUpdate).toHaveBeenCalledTimes(1);
            expect(names(store.getStickerPacks(room.roomId))).toEqual(["Pack of !s1:example.org"]);
        });
    });

    describe("membership", () => {
        it("drops an enabled pack's stickers when the user leaves its room, and offers them again on rejoining", () => {
            const room = roomWithPacks("!a:example.org", { cats: stickerPack("Cats", "cat") });
            enable({ "!a:example.org": ["cats"] });
            const onUpdate = vi.fn();
            store.on(ImagePackStoreEvent.Update, onUpdate);

            updateMembership(test, room, KnownMembership.Leave);
            expect(store.getStickerPacks()).toEqual([]);
            expect(store.getEnabledPacks()[0].pack).toBeUndefined();

            updateMembership(test, room, KnownMembership.Join);
            expect(names(store.getStickerPacks())).toEqual(["Cats"]);
            expect(onUpdate).toHaveBeenCalledTimes(2);
        });

        it("tells of rooms the client learns of", () => {
            const onUpdate = vi.fn();
            store.on(ImagePackStoreEvent.Update, onUpdate);

            const room = roomWithPacks("!new:example.org", { cats: stickerPack("Cats", "cat") });
            test.client.emit(ClientEvent.Room, room);

            expect(onUpdate).toHaveBeenCalledTimes(1);
        });
    });

    describe("own pack rooms", () => {
        it("finds the image pack rooms the user created and is in, the oldest first", () => {
            makeRoom(test, "!theirs:example.org", { type: ImagePackRoomType.Unstable, creator: "@alice:example.org" });
            makeRoom(test, "!left:example.org", {
                type: ImagePackRoomType.Unstable,
                membership: KnownMembership.Leave,
            });
            makeRoom(test, "!chat:example.org");
            const older = makeRoom(test, "!older:example.org", { type: ImagePackRoomType.Stable });
            const newer = makeRoom(test, "!newer:example.org", { type: ImagePackRoomType.Unstable });
            newer.currentState.setStateEvents([
                stateEvent(newer.roomId, EventType.RoomCreate, "", { type: ImagePackRoomType.Unstable }, { ts: 9e12 }),
            ]);

            expect(store.getOwnPackRooms()).toEqual([older, newer]);
        });

        it("marks the user's own packs, and lists them whether or not they are enabled", () => {
            const roomId = "!mine:example.org";
            makeRoom(test, roomId, {
                type: ImagePackRoomType.Unstable,
                state: [packEvent(roomId, "a", stickerPack("A", "a")), packEvent(roomId, "b", stickerPack("B", "b"))],
            });
            enable({ [roomId]: ["a"] });

            expect(store.getStickerPacks()).toMatchObject([{ name: "A", own: true }]);
            expect(store.getOwnPacks().map((pack) => [pack.name, pack.source, pack.own])).toEqual([
                ["A", ImagePackSource.Enabled, true],
                ["B", ImagePackSource.Room, true],
            ]);
        });

        it("finds a pack room again once the user joins it", () => {
            const room = makeRoom(test, "!mine:example.org", {
                type: ImagePackRoomType.Unstable,
                membership: KnownMembership.Invite,
            });
            expect(store.getOwnPackRooms()).toEqual([]);

            updateMembership(test, room, KnownMembership.Join);

            expect(store.getOwnPackRooms()).toEqual([room]);
        });
    });

    describe("the legacy personal pack", () => {
        it("offers im.ponies.user_emotes last", () => {
            roomWithPacks("!room:example.org", { cats: stickerPack("Cats", "cat") });
            setAccountData(test, LEGACY_USER_PACK_EVENT_TYPE, {
                images: { party: { url: "mxc://example.org/party" } },
                pack: { display_name: "My stickers" },
            });

            const packs = store.getStickerPacks("!room:example.org");

            expect(names(packs)).toEqual(["Cats", "My stickers"]);
            expect(packs[1]).toMatchObject({ source: ImagePackSource.Legacy, own: false });
            expect(packs[1].roomId).toBeUndefined();
        });

        it("has no name of its own unless the pack gives one", () => {
            setAccountData(test, LEGACY_USER_PACK_EVENT_TYPE, {
                images: { party: { url: "mxc://example.org/party" } },
            });

            expect(store.getStickerPacks()[0]).toMatchObject({ name: undefined, avatarUrl: "mxc://example.org/party" });
        });

        it("stops offering it once the user moved it into their own packs, and tells of that", () => {
            setAccountData(test, LEGACY_USER_PACK_EVENT_TYPE, {
                images: { party: { url: "mxc://example.org/party" } },
            });
            const onUpdate = vi.fn();
            store.on(ImagePackStoreEvent.Update, onUpdate);

            setAccountData(test, "im.vector.web.settings", { "Stickers.legacyPackMoved": true });

            expect(onUpdate).toHaveBeenCalled();
            expect(store.getStickerPacks()).toEqual([]);
            expect(store.getLegacyPack()).toMatchObject({ source: ImagePackSource.Legacy });
            expect(store.getPackStatus(store.getLegacyPack()!)).toBe(StickerPackStatus.Legacy);
        });
    });

    describe("copies and what each pack is to the user", () => {
        const MINE = "!mine:example.org";
        const HIKES = "!hikes:example.org";

        const ownRoom = (packs: Record<string, object>): Room =>
            makeRoom(test, MINE, {
                type: ImagePackRoomType.Unstable,
                state: Object.entries(packs).map(([stateKey, content]) => packEvent(MINE, stateKey, content)),
            });

        const copyOf = (name: string, roomId: string, stateKey: string, ...shortcodes: string[]): object => {
            const content = stickerPack(name, ...shortcodes) as { pack: object };
            return {
                ...content,
                pack: { ...content.pack, "dev.hloth.telement.source": { room_id: roomId, state_key: stateKey } },
            };
        };

        it("offers the user's copy of a pack in place of the pack it was copied from", () => {
            roomWithPacks(HIKES, { trail: stickerPack("Trail days", "tent"), lake: stickerPack("Lake", "boat") });
            ownRoom({
                "mine": stickerPack("Moods", "smile"),
                "trail-copy": copyOf("Trail days", HIKES, "trail", "tent"),
            });
            enable({ [MINE]: ["mine", "trail-copy"] });

            const packs = store.getStickerPacks(HIKES);

            expect(packs.map((pack) => [pack.name, pack.roomId])).toEqual([
                ["Moods", MINE],
                ["Trail days", MINE],
                ["Lake", HIKES],
            ]);
            expect(packs[1].copiedFrom).toEqual({ roomId: HIKES, stateKey: "trail" });
            expect(store.findCopy(HIKES, "trail")).toBe(packs[1]);
            expect(store.findCopy(HIKES, "lake")).toBeUndefined();
        });

        it("tells packs the user made, copies, added packs, packs other clients enabled and packs to add apart", () => {
            roomWithPacks(HIKES, {
                trail: stickerPack("Trail days", "tent"),
                lake: stickerPack("Lake", "boat"),
                peaks: stickerPack("Peaks", "peak"),
            });
            ownRoom({
                "mine": stickerPack("Moods", "smile"),
                "trail-copy": copyOf("Trail days", HIKES, "trail", "tent"),
            });
            enable({ [MINE]: ["mine", "trail-copy"], [HIKES]: ["lake"] });
            const offered = store.getStickerPacks(HIKES);
            const status = (roomId: string, name: string): StickerPackStatus =>
                store.getPackStatus(offered.find((pack) => pack.roomId === roomId && pack.name === name)!);
            // The pack a sticker names, which the store no longer offers as the user has a copy of it
            const named = store.findPackForSticker(
                {
                    "url": "mxc://example.org/tent",
                    "com.beeper.msc4459.image_source_packs": {
                        "mxc://example.org/tent": { room_id: HIKES, state_key: "trail", shortcode: "tent" },
                    },
                },
                HIKES,
            );

            expect(status(MINE, "Moods")).toBe(StickerPackStatus.Created);
            expect(status(MINE, "Trail days")).toBe(StickerPackStatus.Copy);
            expect(status(HIKES, "Lake")).toBe(StickerPackStatus.Enabled);
            expect(status(HIKES, "Peaks")).toBe(StickerPackStatus.Available);
            expect(named.kind === "pack" && named.pack.roomId).toBe(HIKES);
            expect(named.kind === "pack" && store.getPackStatus(named.pack)).toBe(StickerPackStatus.Added);
        });
    });

    it("reads a room's pack by its state key, if the user is in the room", () => {
        const room = roomWithPacks("!packs:example.org", { cats: stickerPack("Cats", "cat") });
        enable({ "!packs:example.org": ["cats"] });

        expect(store.getPack(room.roomId, "cats")).toMatchObject({ name: "Cats", source: ImagePackSource.Enabled });
        expect(store.getPack(room.roomId, "dogs")).toBeUndefined();
        updateMembership(test, room, KnownMembership.Leave);
        expect(store.getPack(room.roomId, "cats")).toBeUndefined();
    });

    it("lists a room's own packs by name, those without stickers too, if the user is in the room", () => {
        const room = roomWithPacks("!packs:example.org", {
            dogs: stickerPack("Dogs", "dog"),
            empty: { images: {}, pack: { display_name: "Birds" } },
        });

        expect(store.getRoomPacks(room.roomId).map((pack) => [pack.name, pack.stickers.length])).toEqual([
            ["Birds", 0],
            ["Dogs", 1],
        ]);
        updateMembership(test, room, KnownMembership.Leave);
        expect(store.getRoomPacks(room.roomId)).toEqual([]);
    });

    describe("shared packs", () => {
        const SNAPSHOT = "mxc://example.org/snapshot";
        const sharedPack = { ...stickerPack("Cats", "cat"), pack: { display_name: "Cats" } };
        const publicRoom = (joinRule: string, content: object = sharedPack): Room =>
            makeRoom(test, "!public:example.org", {
                joinRule,
                state: [
                    stateEvent("!public:example.org", EventType.RoomMember, ME, { membership: "join" }),
                    packEvent("!public:example.org", "cats", content),
                ],
            });

        it("shows a shared pack from its snapshot, as one the user can add", () => {
            const pack = store.packFromSnapshot(
                { roomId: "!public:example.org", stateKey: "cats", via: ["example.org"], content: sharedPack },
                SNAPSHOT,
            )!;

            expect(pack).toMatchObject({
                source: ImagePackSource.Snapshot,
                roomId: "!public:example.org",
                stateKey: "cats",
                own: false,
                name: "Cats",
                snapshot: { url: SNAPSHOT, via: ["example.org"] },
            });
            expect(pack.stickers.map((image) => image.shortcode)).toEqual(["cat"]);
            expect(store.getPackStatus(pack)).toBe(StickerPackStatus.Available);
            expect(store.isPackShared(pack)).toBe(true);
            expect(store.getPackLink(pack)).toBe(
                "https://matrix.to/#/!public:example.org?via=example.org" +
                    "&dev.hloth.telement.snapshot=mxc%3A%2F%2Fexample.org%2Fsnapshot",
            );
        });

        it("shows nothing for a snapshot without a pack", () => {
            expect(
                store.packFromSnapshot(
                    { roomId: "!public:example.org", stateKey: "cats", via: [], content: {} },
                    SNAPSHOT,
                ),
            ).toBeUndefined();
        });

        it("tells a pack in a public or knockable room as shared, and links to it while it names a snapshot", () => {
            const named = {
                ...sharedPack,
                pack: { "display_name": "Cats", "dev.hloth.telement.snapshot": { url: SNAPSHOT, via: [] } },
            };
            publicRoom("public", named);
            const pack = store.getPack("!public:example.org", "cats")!;

            expect(pack.snapshot).toEqual({ url: SNAPSHOT, via: [] });
            expect(store.isPackShared(pack)).toBe(true);
            expect(store.getPackLink(pack)).toBe(
                "https://matrix.to/#/!public:example.org?via=example.org" +
                    "&dev.hloth.telement.snapshot=mxc%3A%2F%2Fexample.org%2Fsnapshot",
            );
        });

        it("links to no shared pack without a snapshot, and to no pack that isn't shared", () => {
            publicRoom("knock");
            expect(store.isPackShared(store.getPack("!public:example.org", "cats")!)).toBe(true);
            expect(store.getPackLink(store.getPack("!public:example.org", "cats")!)).toBeUndefined();

            store.destroy();
            store = ImagePackStore.of(test.client);
            publicRoom("invite", {
                ...sharedPack,
                pack: { "dev.hloth.telement.snapshot": { url: SNAPSHOT, via: [] } },
            });
            const pack = store.getPack("!public:example.org", "cats")!;
            expect(store.isPackShared(pack)).toBe(false);
            expect(store.getPackLink(pack)).toBeUndefined();
        });
    });

    describe("findPackForSticker", () => {
        const sticker = (url: string, extra: object = {}): object => ({ body: "😺", url, info: {}, ...extra });

        it("finds the pack a sticker names, in a room the user is in", () => {
            roomWithPacks("!packs:example.org", { cats: stickerPack("Cats", "cat") });

            const found = store.findPackForSticker(
                sticker("mxc://example.org/cat", {
                    "com.beeper.msc4459.image_source_packs": {
                        "mxc://example.org/cat": { room_id: "!packs:example.org", state_key: "cats", shortcode: "cat" },
                    },
                }),
            );

            expect(found).toMatchObject({ kind: "pack", pack: { name: "Cats" }, sticker: { shortcode: "cat" } });
        });

        it("tells of the pack a sticker names in a room the user isn't in", () => {
            expect(
                store.findPackForSticker(
                    sticker("mxc://example.org/cat", {
                        "m.image_source_packs": {
                            "mxc://example.org/cat": {
                                room_id: "!public:example.org",
                                state_key: "cats",
                                shortcode: "cat",
                                via: ["example.org", 7],
                            },
                        },
                    }),
                ),
            ).toEqual({
                kind: "unreadable",
                roomId: "!public:example.org",
                stateKey: "cats",
                shortcode: "cat",
                via: ["example.org"],
            });
        });

        it("tells of the snapshot a sticker names for a shared pack, and ignores one that isn't media", () => {
            const named = (snapshot: unknown): object =>
                sticker("mxc://example.org/cat", {
                    "com.beeper.msc4459.image_source_packs": {
                        "mxc://example.org/cat": {
                            "room_id": "!public:example.org",
                            "state_key": "cats",
                            "dev.hloth.telement.snapshot": snapshot,
                        },
                    },
                });

            expect(store.findPackForSticker(named("mxc://example.org/snapshot"))).toMatchObject({
                kind: "unreadable",
                snapshot: "mxc://example.org/snapshot",
            });
            expect(store.findPackForSticker(named("https://example.org/snapshot"))).not.toHaveProperty("snapshot");
        });

        it("finds a pack with the sticker's image among the room's, the user's own, then any room's", () => {
            roomWithPacks("!room:example.org", { cats: stickerPack("Room cats", "cat") });
            roomWithPacks("!elsewhere:example.org", { dogs: stickerPack("Dogs", "dog") });

            expect(store.findPackForSticker(sticker("mxc://example.org/cat"), "!room:example.org")).toMatchObject({
                kind: "pack",
                pack: { name: "Room cats", source: ImagePackSource.Room },
            });
            expect(store.findPackForSticker(sticker("mxc://example.org/dog"), "!room:example.org")).toMatchObject({
                kind: "pack",
                pack: { name: "Dogs" },
            });
        });

        it("links to the pack of a sticker bridged from Telegram, and finds nothing for others", () => {
            const bridged = (packUrl: string): object =>
                sticker("mxc://example.org/tg", {
                    info: { "fi.mau.bridged_sticker": { network: "telegram", id: "1", pack_url: packUrl } },
                });

            expect(store.findPackForSticker(bridged("https://t.me/addstickers/Cats"))).toEqual({
                kind: "link",
                url: "https://t.me/addstickers/Cats",
            });
            expect(store.findPackForSticker(bridged("javascript:alert(1)"))).toEqual({ kind: "none" });
            expect(store.findPackForSticker(sticker("mxc://example.org/unknown"))).toEqual({ kind: "none" });
            expect(store.findPackForSticker({ body: "no url" })).toEqual({ kind: "none" });
        });
    });

    it("keeps the recent and favorite stickers, telling of their changes", () => {
        const onUpdate = vi.fn();
        store.on(ImagePackStoreEvent.Update, onUpdate);
        const cat = { url: "mxc://example.org/cat", body: "😺", info: {} };

        setAccountData(test, "dev.hloth.telement.recent_stickers", { stickers: [cat] });
        setAccountData(test, "dev.hloth.telement.favorite_stickers", { stickers: [cat] });

        expect(store.getRecentStickers()).toEqual([cat]);
        expect(store.getFavoriteStickers()).toEqual([cat]);
        expect(onUpdate).toHaveBeenCalledTimes(2);
    });

    it("stops listening once destroyed", () => {
        const onUpdate = vi.fn();
        store.on(ImagePackStoreEvent.Update, onUpdate);
        store.destroy();

        enable({});

        expect(onUpdate).not.toHaveBeenCalled();
        expect(ImagePackStore.of(test.client)).not.toBe(store);
        ImagePackStore.of(test.client).destroy();
    });
});
