/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from "vitest";
import { ClientEvent, EventType, type ICreateRoomOpts, type Room } from "matrix-js-sdk/src/matrix";

import {
    ImagePackEventType,
    ImagePackRoomsEventType,
    LEGACY_USER_PACK_EVENT_TYPE,
    PACK_SNAPSHOT_FIELD,
    PACK_SOURCE_FIELD,
    SHARED_PACK_ROOM_FIELD,
} from "./imagePackEvents";
import { FAVORITE_STICKERS_EVENT_TYPE } from "./stickerCollections";
import { type ImagePack, ImagePackStore } from "./ImagePackStore";
import { ImagePackRoomType } from "./imagePackRoom";
import {
    ImagePackWriter,
    MAX_PACK_CONTENT_BYTES,
    packContentSize,
    PackPermissionError,
    packStateKey,
    PackTooLargeError,
    stickerShortcode,
} from "./ImagePackWriter";
import {
    makeRoom,
    ME,
    packEvent,
    setAccountData,
    setUpStickerTestClient,
    stateEvent,
    type StickerTestClient,
    updateRoomState,
} from "./__mocks__/stickerTestClient";

const PACK_ROOM = "!packs:example.org";

describe("ImagePackWriter", () => {
    let test: StickerTestClient;
    let writer: ImagePackWriter;

    const permissions = (roomId: string, levels: object = { state_default: 100, events_default: 100 }) => [
        stateEvent(roomId, EventType.RoomMember, ME, { membership: "join" }),
        stateEvent(roomId, EventType.RoomPowerLevels, "", { users: { [ME]: 100 }, ...levels }),
    ];

    const packRoom = (...state: ReturnType<typeof packEvent>[]): Room =>
        makeRoom(test, PACK_ROOM, { type: ImagePackRoomType.Unstable, state: [...permissions(PACK_ROOM), ...state] });

    const sent = (): Array<[string, string, object, string]> =>
        vi
            .mocked(test.client.sendStateEvent)
            .mock.calls.map(([roomId, type, content, stateKey]) => [roomId, type, content, stateKey!]);

    const accountData = (type: string): object | undefined => test.accountData.get(type)?.getContent();

    beforeEach(() => {
        test = setUpStickerTestClient();
        writer = ImagePackWriter.of(test.client);
        vi.mocked(test.client.setAccountData).mockImplementation(async (type, content) => {
            setAccountData(test, type, content);
            return {};
        });
    });

    it("is one writer per client", () => {
        expect(ImagePackWriter.of(test.client)).toBe(writer);
    });

    describe("the pack room", () => {
        beforeEach(() => {
            vi.mocked(test.client.createRoom).mockImplementation(async () => {
                packRoom();
                return { room_id: PACK_ROOM };
            });
        });

        it("creates a private pack room where only the user may send anything, its encryption left to the server", async () => {
            const room = await writer.getOrCreatePackRoom();

            expect(room.roomId).toBe(PACK_ROOM);
            const options = vi.mocked(test.client.createRoom).mock.calls[0][0] as ICreateRoomOpts;
            expect(options).toEqual({
                name: "Telement stickers",
                topic: "Your sticker packs from Telement. Leaving this room deletes them.",
                preset: "private_chat",
                visibility: "private",
                creation_content: { type: "com.beeper.image_pack" },
                initial_state: [
                    { type: "m.room.guest_access", state_key: "", content: { guest_access: "forbidden" } },
                    { type: "m.room.history_visibility", state_key: "", content: { history_visibility: "joined" } },
                ],
                power_level_content_override: { events_default: 100, state_default: 100, invite: 100 },
            });
            expect(JSON.stringify(options)).not.toContain("m.room.encryption");
            expect(JSON.stringify(options)).not.toContain("m.room.avatar");
        });

        it("makes the room low priority, and still creates it when that fails", async () => {
            vi.mocked(test.client.setRoomTag).mockRejectedValue(new Error("offline"));

            await expect(writer.getOrCreatePackRoom()).resolves.toMatchObject({ roomId: PACK_ROOM });

            expect(test.client.setRoomTag).toHaveBeenCalledWith(PACK_ROOM, "m.lowpriority", {});
        });

        it("reuses the user's pack room, and creates only one when asked twice at once", async () => {
            const [first, second] = await Promise.all([writer.getOrCreatePackRoom(), writer.getOrCreatePackRoom()]);
            await writer.getOrCreatePackRoom();

            expect(first).toBe(second);
            expect(test.client.createRoom).toHaveBeenCalledTimes(1);
        });

        it("waits for a new room to come down the sync", async () => {
            vi.mocked(test.client.createRoom).mockResolvedValue({ room_id: PACK_ROOM });
            const created = writer.getOrCreatePackRoom();
            await Promise.resolve();

            const room = packRoom();
            test.client.emit(ClientEvent.Room, makeRoom(test, "!other:example.org"));
            test.client.emit(ClientEvent.Room, room);

            await expect(created).resolves.toBe(room);
        });
    });

    describe("createPack", () => {
        it("writes the pack under both names, with emoji and order, and enables it", async () => {
            packRoom();

            const { roomId, stateKey } = await writer.createPack({
                name: "Cats",
                stickers: [
                    { url: "mxc://example.org/a", info: { w: 256, h: 256 }, emoji: ["😺", "👋"] },
                    { url: "mxc://example.org/b", info: { w: 256, h: 200 }, emoji: ["😺"] },
                ],
            });

            expect(roomId).toBe(PACK_ROOM);
            expect(stateKey).toMatch(/^cats-[a-z0-9]{6}$/);
            const content = {
                images: {
                    smiley_cat: {
                        "url": "mxc://example.org/a",
                        "body": "😺",
                        "info": { "w": 256, "h": 256, "dev.hloth.telement.emoji": ["😺", "👋"] },
                        "fi.mau.msc4389.order": 0,
                    },
                    smiley_cat_2: {
                        "url": "mxc://example.org/b",
                        "body": "😺",
                        "info": { "w": 256, "h": 200, "dev.hloth.telement.emoji": ["😺"] },
                        "fi.mau.msc4389.order": 1,
                    },
                },
                pack: { display_name: "Cats", usage: ["sticker"] },
            };
            expect(sent()).toEqual([
                [PACK_ROOM, ImagePackEventType.Stable, content, stateKey],
                [PACK_ROOM, ImagePackEventType.Unstable, content, stateKey],
            ]);
            const enabled = { rooms: { [PACK_ROOM]: { [stateKey]: {} } } };
            expect(accountData(ImagePackRoomsEventType.Stable)).toEqual(enabled);
            expect(accountData(ImagePackRoomsEventType.Unstable)).toEqual(enabled);
        });

        it("names the pack's icon when it has one", async () => {
            packRoom();

            await writer.createPack({ name: "Dogs", avatarUrl: "mxc://example.org/icon" });

            expect(sent()[0][2]).toEqual({
                images: {},
                pack: { display_name: "Dogs", avatar_url: "mxc://example.org/icon", usage: ["sticker"] },
            });
        });

        it("keeps more of the pack part it is given, but not over its name, icon and usage", async () => {
            packRoom();
            const source = { source: "telegram", name: "Dogs_by_x" };

            await writer.createPack({
                name: "Dogs",
                meta: { "dev.hloth.telement.imported_from": source, "display_name": "Cats", "usage": ["emoticon"] },
            });

            expect(sent()[0][2]).toEqual({
                images: {},
                pack: { "display_name": "Dogs", "usage": ["sticker"], "dev.hloth.telement.imported_from": source },
            });
        });

        it("creates a room's own pack in that room, enabling nothing and creating no pack room", async () => {
            const hikes = "!hikes:example.org";
            makeRoom(test, hikes, { state: permissions(hikes, { state_default: 50 }) });

            const { roomId, stateKey } = await writer.createPack(
                { name: "Trail days", stickers: [{ url: "mxc://example.org/t", info: {}, emoji: ["🏕️"] }] },
                hikes,
            );

            expect(roomId).toBe(hikes);
            expect(sent().map(([room, type, , key]) => [room, type, key])).toEqual([
                [hikes, ImagePackEventType.Stable, stateKey],
                [hikes, ImagePackEventType.Unstable, stateKey],
            ]);
            expect(test.client.createRoom).not.toHaveBeenCalled();
            expect(test.client.setAccountData).not.toHaveBeenCalled();
        });
    });

    describe("copyPack", () => {
        const OTHER_ROOM = "!other:example.org";

        const otherPack = (content: object): ImagePack => {
            const room = makeRoom(test, OTHER_ROOM, {
                name: "Hikes",
                state: [packEvent(OTHER_ROOM, "trail", content)],
            });
            const store = ImagePackStore.of(test.client);
            const pack = store.findPackForSticker({ url: "mxc://example.org/tent" }, room.roomId);
            store.destroy();
            if (pack.kind !== "pack") throw new Error("No pack");
            return pack.pack;
        };

        it("copies a pack's stickers to the user's pack room, naming the pack it came from, and enables the copy", async () => {
            packRoom();
            const pack = otherPack({
                "images": {
                    tent: {
                        "url": "mxc://example.org/tent",
                        "body": "⛺",
                        "info": { "w": 256, "h": 256, "dev.hloth.telement.emoji": ["⛺"] },
                        "usage": ["sticker"],
                        "fi.mau.msc4389.order": 7,
                        "org.example.image": "kept",
                    },
                    smile: { url: "mxc://example.org/smile", usage: ["emoticon"] },
                    tree: { "url": "mxc://example.org/tree", "fi.mau.msc4389.order": 2 },
                },
                "pack": {
                    "display_name": "Trail days",
                    "avatar_url": "mxc://example.org/icon",
                    "attribution": "by Ana",
                    "org.example.pack": "kept",
                },
                "org.example.top": "dropped",
            });

            const { roomId, stateKey } = await writer.copyPack(pack);

            expect(roomId).toBe(PACK_ROOM);
            expect(stateKey).toMatch(/^trail-days-[a-z0-9]{6}$/);
            const content = {
                images: {
                    tree: { "url": "mxc://example.org/tree", "fi.mau.msc4389.order": 0 },
                    tent: {
                        "url": "mxc://example.org/tent",
                        "body": "⛺",
                        "info": { "w": 256, "h": 256, "dev.hloth.telement.emoji": ["⛺"] },
                        "fi.mau.msc4389.order": 1,
                        "org.example.image": "kept",
                    },
                },
                pack: {
                    "display_name": "Trail days",
                    "avatar_url": "mxc://example.org/icon",
                    "attribution": "by Ana",
                    "org.example.pack": "kept",
                    "usage": ["sticker"],
                    "dev.hloth.telement.source": { room_id: OTHER_ROOM, state_key: "trail" },
                },
            };
            expect(sent()).toEqual([
                [PACK_ROOM, ImagePackEventType.Stable, content, stateKey],
                [PACK_ROOM, ImagePackEventType.Unstable, content, stateKey],
            ]);
            expect(accountData(ImagePackRoomsEventType.Stable)).toEqual({ rooms: { [PACK_ROOM]: { [stateKey]: {} } } });
        });

        it("keeps the room's name and avatar that a pack shows, but not an icon that is only its first sticker", async () => {
            packRoom();
            const pack = otherPack({ images: { tent: { url: "mxc://example.org/tent" } } });

            await writer.copyPack(pack);

            expect(sent()[0][2]).toMatchObject({ pack: { display_name: "Hikes" } });
            expect((sent()[0][2] as { pack: object }).pack).not.toHaveProperty("avatar_url");
        });

        it("copies the legacy personal pack under the name it is given, without a source", async () => {
            packRoom();
            setAccountData(test, LEGACY_USER_PACK_EVENT_TYPE, { images: { tent: { url: "mxc://example.org/tent" } } });
            const store = ImagePackStore.of(test.client);
            const legacy = store.getLegacyPack()!;
            store.destroy();

            const { stateKey } = await writer.copyPack(legacy, "My stickers");

            expect(stateKey).toMatch(/^my-stickers-[a-z0-9]{6}$/);
            expect(sent()[0][2]).toEqual({
                images: { tent: { "url": "mxc://example.org/tent", "fi.mau.msc4389.order": 0 } },
                pack: { display_name: "My stickers", usage: ["sticker"] },
            });
        });

        it("refuses a copy too large to send, before creating anything", async () => {
            packRoom();
            const images = Object.fromEntries(
                Array.from({ length: 400 }, (_, i) => [
                    `sticker_${i}`,
                    { url: `mxc://example.org/${"x".repeat(150)}${i}`, body: "x".repeat(20) },
                ]),
            );
            const pack = otherPack({ images: { ...images, tent: { url: "mxc://example.org/tent" } } });

            await expect(writer.copyPack(pack)).rejects.toBeInstanceOf(PackTooLargeError);
            expect(test.client.sendStateEvent).not.toHaveBeenCalled();
        });
    });

    describe("changing a pack", () => {
        const roomWithCats = (): Room =>
            packRoom(
                packEvent(PACK_ROOM, "cats", {
                    "images": {
                        smiley_cat: {
                            "url": "mxc://example.org/a",
                            "body": "😺",
                            "fi.mau.msc4389.order": 4,
                            "org.example.image": "kept",
                        },
                        zzz: { "url": "mxc://example.org/z", "fi.mau.msc4389.order": 1 },
                        broken: { url: "https://example.org/broken.png" },
                    },
                    "pack": { "display_name": "Cats", "usage": ["sticker"], "org.example.pack": "kept" },
                    "org.example.top": "kept",
                }),
            );

        it("adds stickers at the end, numbering every image and keeping what it doesn't know", async () => {
            roomWithCats();

            await writer.addStickers(PACK_ROOM, "cats", [
                { url: "mxc://example.org/b", info: {}, emoji: ["😺"] },
                { url: "mxc://example.org/c", info: {}, emoji: [] },
            ]);

            const [, , content] = sent()[0];
            expect(content).toMatchObject({
                "images": {
                    zzz: { "url": "mxc://example.org/z", "fi.mau.msc4389.order": 0 },
                    smiley_cat: { "fi.mau.msc4389.order": 1, "org.example.image": "kept" },
                    smiley_cat_2: { "url": "mxc://example.org/b", "body": "😺", "fi.mau.msc4389.order": 2 },
                    broken: { url: "https://example.org/broken.png" },
                },
                "pack": { "display_name": "Cats", "org.example.pack": "kept" },
                "org.example.top": "kept",
            });
            const added = Object.entries((content as { images: Record<string, object> }).images).find(
                ([, image]) => (image as { url: string }).url === "mxc://example.org/c",
            )!;
            expect(added[0]).toMatch(/^sticker_[a-z0-9]{6}$/);
            expect(added[1]).toEqual({ "url": "mxc://example.org/c", "info": {}, "fi.mau.msc4389.order": 3 });
        });

        it("writes a new pack over one, keeping its state key and the pack part's other fields, and enables it", async () => {
            roomWithCats();

            const result = await writer.replacePack(PACK_ROOM, "cats", {
                name: "Kittens",
                avatarUrl: "mxc://example.org/icon",
                stickers: [{ url: "mxc://example.org/k", info: {}, emoji: ["🐱"] }],
                meta: { "dev.hloth.telement.imported_from": { source: "telegram", name: "Kittens_by_x" } },
            });

            expect(result).toEqual({ stable: true, unstable: true });
            const [roomId, , content, stateKey] = sent()[0];
            expect([roomId, stateKey]).toEqual([PACK_ROOM, "cats"]);
            expect(content).toEqual({
                images: {
                    cat: {
                        "url": "mxc://example.org/k",
                        "body": "🐱",
                        "info": expect.any(Object),
                        "fi.mau.msc4389.order": 0,
                    },
                },
                pack: {
                    "display_name": "Kittens",
                    "avatar_url": "mxc://example.org/icon",
                    "usage": ["sticker"],
                    "org.example.pack": "kept",
                    "dev.hloth.telement.imported_from": { source: "telegram", name: "Kittens_by_x" },
                },
            });
            expect(accountData(ImagePackRoomsEventType.Stable)).toEqual({ rooms: { [PACK_ROOM]: { cats: {} } } });
        });

        it("drops the old icon when the new pack has none", async () => {
            packRoom(
                packEvent(PACK_ROOM, "cats", {
                    images: {},
                    pack: { display_name: "Cats", avatar_url: "mxc://example.org/old", usage: ["sticker"] },
                }),
            );

            await writer.replacePack(PACK_ROOM, "cats", { name: "Cats", stickers: [] });

            expect((sent()[0][2] as { pack: object }).pack).toEqual({ display_name: "Cats", usage: ["sticker"] });
        });

        it("renames a pack, keeping the rest of it", async () => {
            roomWithCats();

            await writer.renamePack(PACK_ROOM, "cats", "Kittens");

            expect(sent()[0][2]).toMatchObject({
                pack: { "display_name": "Kittens", "usage": ["sticker"], "org.example.pack": "kept" },
                images: { smiley_cat: { url: "mxc://example.org/a" } },
            });
        });

        it("removes stickers", async () => {
            roomWithCats();

            await writer.removeStickers(PACK_ROOM, "cats", ["smiley_cat"]);

            expect(Object.keys((sent()[0][2] as { images: object }).images)).toEqual(["zzz", "broken"]);
        });

        it("deletes a pack under both names and disables it", async () => {
            roomWithCats();
            await writer.enablePack(PACK_ROOM, "cats");

            await writer.deletePack(PACK_ROOM, "cats");

            expect(sent()).toEqual([
                [PACK_ROOM, ImagePackEventType.Stable, {}, "cats"],
                [PACK_ROOM, ImagePackEventType.Unstable, {}, "cats"],
            ]);
            expect(accountData(ImagePackRoomsEventType.Stable)).toEqual({ rooms: {} });
            expect(accountData(ImagePackRoomsEventType.Unstable)).toEqual({ rooms: {} });
        });

        it("edits the pack as another device left it, when that device's change came first", async () => {
            const room = roomWithCats();
            // The other device added a sticker, and its change reached this one, as an unstable-only client would
            updateRoomState(test, room, [
                packEvent(
                    PACK_ROOM,
                    "cats",
                    {
                        images: { smiley_cat: { url: "mxc://example.org/a" }, dog: { url: "mxc://example.org/dog" } },
                        pack: { display_name: "Cats" },
                    },
                    { type: ImagePackEventType.Unstable },
                ),
            ]);

            await writer.addStickers(PACK_ROOM, "cats", [{ url: "mxc://example.org/new", info: {}, emoji: ["🐱"] }]);

            const content = sent()[0][2] as {
                images: Record<string, { "url": string; "fi.mau.msc4389.order": number }>;
            };
            const inOrder = Object.values(content.images).sort(
                (a, b) => a["fi.mau.msc4389.order"] - b["fi.mau.msc4389.order"],
            );
            expect(inOrder.map((image) => image.url)).toEqual([
                "mxc://example.org/dog",
                "mxc://example.org/a",
                "mxc://example.org/new",
            ]);
        });

        it("refuses content larger than an event may carry, sending nothing", async () => {
            roomWithCats();
            const images = Object.fromEntries(
                Array.from({ length: 400 }, (_, i) => [
                    `sticker_${i}`,
                    { url: `mxc://example.org/${"x".repeat(140)}` },
                ]),
            );

            await expect(writer.writePack(PACK_ROOM, "cats", { images })).rejects.toBeInstanceOf(PackTooLargeError);
            expect(test.client.sendStateEvent).not.toHaveBeenCalled();
        });

        it("counts a pack's size in bytes as sent", () => {
            expect(packContentSize({ images: {} })).toBe(13);
            expect(packContentSize({ pack: { display_name: "😺" } })).toBe(
                JSON.stringify({ pack: { display_name: "" } }).length + 4,
            );
            expect(MAX_PACK_CONTENT_BYTES).toBeLessThan(65536);
        });
    });

    describe("permissions and failures", () => {
        it("refuses to change packs the user may change under neither name", async () => {
            const room = makeRoom(test, "!group:example.org", {
                state: [
                    stateEvent("!group:example.org", EventType.RoomMember, ME, { membership: "join" }),
                    stateEvent("!group:example.org", EventType.RoomPowerLevels, "", { users: {}, state_default: 50 }),
                ],
            });

            await expect(writer.writePack(room.roomId, "pack", { images: {} })).rejects.toBeInstanceOf(
                PackPermissionError,
            );
            await expect(writer.writePack("!unknown:example.org", "pack", { images: {} })).rejects.toBeInstanceOf(
                PackPermissionError,
            );
        });

        it("writes the one copy the user may change, and says so", async () => {
            const roomId = "!group:example.org";
            makeRoom(test, roomId, {
                state: [
                    stateEvent(roomId, EventType.RoomMember, ME, { membership: "join" }),
                    stateEvent(roomId, EventType.RoomPowerLevels, "", {
                        users: { [ME]: 10 },
                        state_default: 50,
                        events: { [ImagePackEventType.Unstable]: 10 },
                    }),
                ],
            });

            await expect(writer.writePack(roomId, "pack", { images: {} })).resolves.toEqual({
                stable: false,
                unstable: true,
            });
            expect(sent()).toEqual([[roomId, ImagePackEventType.Unstable, { images: {} }, "pack"]]);
        });

        it("retries the second copy once", async () => {
            packRoom();
            vi.mocked(test.client.sendStateEvent)
                .mockResolvedValueOnce({ event_id: "$1" })
                .mockRejectedValueOnce(new Error("timeout"))
                .mockResolvedValueOnce({ event_id: "$2" });

            await expect(writer.writePack(PACK_ROOM, "pack", { images: {} })).resolves.toEqual({
                stable: true,
                unstable: true,
            });
            expect(test.client.sendStateEvent).toHaveBeenCalledTimes(3);
        });

        it("tells when the second copy failed twice, and fails when the first does", async () => {
            packRoom();
            vi.mocked(test.client.sendStateEvent)
                .mockResolvedValueOnce({ event_id: "$1" })
                .mockRejectedValueOnce(new Error("timeout"))
                .mockRejectedValueOnce(new Error("timeout"));

            await expect(writer.writePack(PACK_ROOM, "pack", { images: {} })).resolves.toEqual({
                stable: true,
                unstable: false,
            });

            vi.mocked(test.client.sendStateEvent).mockRejectedValueOnce(new Error("offline"));
            await expect(writer.writePack(PACK_ROOM, "pack", { images: {} })).rejects.toThrow("offline");
        });
    });

    describe("enabled packs", () => {
        it("enables a pack under both names, keeping both lists' packs and what they keep", async () => {
            setAccountData(test, ImagePackRoomsEventType.Stable, {
                "rooms": { "!a:example.org": { cats: { "com.enovale.msc4377.order": "b" } } },
                "org.example.stable": true,
            });
            // Cinny's list, which has a pack the stable one lacks
            setAccountData(test, ImagePackRoomsEventType.Unstable, {
                rooms: { "!b:example.org": { birds: { "org.example.entry": 1 } } },
            });

            await writer.enablePack("!c:example.org", "dogs");

            const rooms = {
                "!a:example.org": { cats: { "com.enovale.msc4377.order": "b" } },
                "!b:example.org": { birds: { "org.example.entry": 1 } },
                "!c:example.org": { dogs: {} },
            };
            expect(accountData(ImagePackRoomsEventType.Stable)).toEqual({ "rooms": rooms, "org.example.stable": true });
            expect(accountData(ImagePackRoomsEventType.Unstable)).toEqual({ rooms });
        });

        it("keeps a pack another device enabled a moment ago", async () => {
            await writer.enablePack("!a:example.org", "cats");
            // The other device's change arrives
            setAccountData(test, ImagePackRoomsEventType.Stable, {
                rooms: { "!a:example.org": { cats: {} }, "!b:example.org": { birds: {} } },
            });

            await writer.enablePack("!c:example.org", "dogs");

            expect(Object.keys((accountData(ImagePackRoomsEventType.Unstable) as { rooms: object }).rooms)).toEqual([
                "!a:example.org",
                "!b:example.org",
                "!c:example.org",
            ]);
        });

        it("disables a pack, dropping its room once it has no enabled pack left", async () => {
            setAccountData(test, ImagePackRoomsEventType.Stable, {
                rooms: { "!a:example.org": { cats: {}, dogs: { "com.enovale.msc4377.order": "a" } } },
            });

            await writer.disablePack("!a:example.org", "cats");
            expect(accountData(ImagePackRoomsEventType.Stable)).toEqual({
                rooms: { "!a:example.org": { dogs: { "com.enovale.msc4377.order": "a" } } },
            });

            await writer.disablePack("!a:example.org", "dogs");
            expect(accountData(ImagePackRoomsEventType.Stable)).toEqual({ rooms: {} });
            expect(accountData(ImagePackRoomsEventType.Unstable)).toEqual({ rooms: {} });
        });

        it("orders the enabled packs as asked, keeping what each entry keeps, and the store follows", async () => {
            for (const room of ["!a:example.org", "!b:example.org"]) {
                makeRoom(test, room, {
                    state: ["cats", "dogs"].map((key) => packEvent(room, key, { images: { x: { url: "mxc://x/y" } } })),
                });
            }
            setAccountData(test, ImagePackRoomsEventType.Stable, {
                rooms: {
                    "!a:example.org": { cats: { "org.example.entry": 1 }, dogs: {} },
                    "!b:example.org": { cats: {} },
                },
            });

            await writer.reorderEnabledPacks([
                { roomId: "!b:example.org", stateKey: "cats" },
                { roomId: "!a:example.org", stateKey: "dogs" },
                { roomId: "!a:example.org", stateKey: "cats" },
            ]);

            const rooms = {
                "!a:example.org": {
                    cats: { "org.example.entry": 1, "com.enovale.msc4377.order": "2" },
                    dogs: { "com.enovale.msc4377.order": "1" },
                },
                "!b:example.org": { cats: { "com.enovale.msc4377.order": "0" } },
            };
            expect(accountData(ImagePackRoomsEventType.Stable)).toEqual({ rooms });
            expect(accountData(ImagePackRoomsEventType.Unstable)).toEqual({ rooms });
            const order = ImagePackStore.of(test.client)
                .getEnabledPacks()
                .map(({ roomId, stateKey }) => `${roomId}/${stateKey}`);
            expect(order).toEqual(["!b:example.org/cats", "!a:example.org/dogs", "!a:example.org/cats"]);

            vi.mocked(test.client.setAccountData).mockClear();
            await writer.reorderEnabledPacks([{ roomId: "!b:example.org", stateKey: "cats" }]);
            expect(test.client.setAccountData).not.toHaveBeenCalled();
        });

        it("writes nothing that doesn't change", async () => {
            await writer.enablePack("!a:example.org", "cats");
            vi.mocked(test.client.setAccountData).mockClear();

            await writer.enablePack("!a:example.org", "cats");
            await writer.disablePack("!a:example.org", "dogs");

            expect(test.client.setAccountData).not.toHaveBeenCalled();
        });
    });

    describe("sharing", () => {
        const SHARED = "!shared:example.org";
        const OTHER = "!other:example.org";
        const SNAPSHOT = "mxc://example.org/snapshot";
        const moods = {
            images: { grin: { "url": "mxc://example.org/grin", "fi.mau.msc4389.order": 0 } },
            pack: { display_name: "Daily moods", avatar_url: "mxc://example.org/icon" },
        };
        const naming = (url: string, content: typeof moods = moods): object => ({
            ...content,
            pack: { ...content.pack, [PACK_SNAPSHOT_FIELD]: { url, via: ["example.org"] } },
        });
        const packAt = (roomId: string, stateKey: string): ImagePack => {
            const store = ImagePackStore.of(test.client);
            const pack = store.getPack(roomId, stateKey)!;
            store.destroy();
            return pack;
        };
        const sharedRoom = (joinRule = "public", ...state: ReturnType<typeof packEvent>[]): Room =>
            makeRoom(test, SHARED, {
                type: ImagePackRoomType.Unstable,
                createContent: { [SHARED_PACK_ROOM_FIELD]: true },
                joinRule,
                state: [...permissions(SHARED), ...state],
            });
        const uploadedSnapshot = async (call = 0): Promise<unknown> => {
            const [blob] = vi.mocked(test.client.uploadContent).mock.calls[call];
            return JSON.parse(await (blob as Blob).text());
        };

        beforeEach(() => {
            vi.mocked(test.client.uploadContent).mockResolvedValue({ content_uri: SNAPSHOT });
            vi.mocked(test.client.createRoom).mockImplementation(async () => {
                sharedRoom();
                return { room_id: SHARED };
            });
        });

        it("moves a pack into a public room of its own that only the user may change, naming its snapshot", async () => {
            packRoom(packEvent(PACK_ROOM, "moods", moods));
            setAccountData(test, ImagePackRoomsEventType.Stable, {
                rooms: { [PACK_ROOM]: { moods: { "com.enovale.msc4377.order": "b" } } },
            });
            const grin = { url: "mxc://example.org/grin", body: "", info: {} };
            setAccountData(test, FAVORITE_STICKERS_EVENT_TYPE, {
                stickers: [{ ...grin, source: { room_id: PACK_ROOM, state_key: "moods", shortcode: "grin" } }],
            });

            expect(await writer.sharePack(packAt(PACK_ROOM, "moods"))).toEqual({ roomId: SHARED, stateKey: "moods" });

            expect(vi.mocked(test.client.createRoom).mock.calls[0][0]).toEqual({
                name: "Daily moods",
                topic: "A sticker pack shared from Telement.",
                preset: "public_chat",
                visibility: "private",
                creation_content: { "type": "com.beeper.image_pack", "dev.hloth.telement.shared_pack": true },
                initial_state: [{ type: "m.room.avatar", state_key: "", content: { url: "mxc://example.org/icon" } }],
                power_level_content_override: { events_default: 100, state_default: 100, invite: 100 },
            });
            expect(test.client.setRoomTag).toHaveBeenCalledWith(SHARED, "m.lowpriority", {});
            expect(sent()).toEqual([
                [SHARED, ImagePackEventType.Stable, naming(SNAPSHOT), "moods"],
                [SHARED, ImagePackEventType.Unstable, naming(SNAPSHOT), "moods"],
                [PACK_ROOM, ImagePackEventType.Stable, {}, "moods"],
                [PACK_ROOM, ImagePackEventType.Unstable, {}, "moods"],
            ]);
            expect(await uploadedSnapshot()).toEqual({
                type: "dev.hloth.telement.image_pack_snapshot",
                version: 1,
                room_id: SHARED,
                state_key: "moods",
                via: ["example.org"],
                content: moods,
            });
            expect(accountData(ImagePackRoomsEventType.Stable)).toEqual({
                rooms: { [SHARED]: { moods: { "com.enovale.msc4377.order": "b" } } },
            });
            expect(accountData(FAVORITE_STICKERS_EVENT_TYPE)).toEqual({
                stickers: [{ ...grin, source: { room_id: SHARED, state_key: "moods", shortcode: "grin" } }],
            });
        });

        it("shares a pack again in the room made to share it", async () => {
            sharedRoom("invite", packEvent(SHARED, "moods", moods));

            expect(await writer.sharePack(packAt(SHARED, "moods"))).toEqual({ roomId: SHARED, stateKey: "moods" });

            expect(test.client.createRoom).not.toHaveBeenCalled();
            expect(sent()).toEqual([
                [SHARED, EventType.RoomJoinRules, { join_rule: "public" }, ""],
                [SHARED, ImagePackEventType.Stable, naming(SNAPSHOT), "moods"],
                [SHARED, ImagePackEventType.Unstable, naming(SNAPSHOT), "moods"],
            ]);
        });

        it("stops sharing: the room becomes invite-only and the pack names no snapshot", async () => {
            sharedRoom("public", packEvent(SHARED, "moods", naming("mxc://example.org/old")));

            await writer.stopSharing(packAt(SHARED, "moods"));

            expect(sent()).toEqual([
                [SHARED, EventType.RoomJoinRules, { join_rule: "invite" }, ""],
                [SHARED, ImagePackEventType.Stable, moods, "moods"],
                [SHARED, ImagePackEventType.Unstable, moods, "moods"],
            ]);
            expect(test.client.uploadContent).not.toHaveBeenCalled();
        });

        it("uploads a new snapshot whenever a shared pack changes", async () => {
            sharedRoom("public", packEvent(SHARED, "moods", naming("mxc://example.org/old")));

            await writer.renamePack(SHARED, "moods", "Moods");

            const renamed = { ...moods, pack: { ...moods.pack, display_name: "Moods" } };
            expect(sent()[0]).toEqual([SHARED, ImagePackEventType.Stable, naming(SNAPSHOT, renamed), "moods"]);
            expect(await uploadedSnapshot()).toMatchObject({ content: renamed });
        });

        it("writes a pack in a room made to share it but no longer shared without a snapshot", async () => {
            sharedRoom("invite", packEvent(SHARED, "moods", moods));

            await writer.renamePack(SHARED, "moods", "Moods");

            expect(sent()[0][2]).toEqual({ ...moods, pack: { ...moods.pack, display_name: "Moods" } });
            expect(test.client.uploadContent).not.toHaveBeenCalled();
        });

        it("checks a shared pack's size before uploading its snapshot", async () => {
            sharedRoom("public");
            const images = { big: { url: "mxc://example.org/big", body: "x".repeat(MAX_PACK_CONTENT_BYTES) } };

            await expect(writer.writePack(SHARED, "moods", { images })).rejects.toThrow(PackTooLargeError);
            expect(test.client.uploadContent).not.toHaveBeenCalled();
        });

        it("closes the room of a shared pack it deletes, which holds nothing else", async () => {
            sharedRoom("public", packEvent(SHARED, "moods", naming(SNAPSHOT)));

            await writer.deletePack(SHARED, "moods");

            expect(sent()).toEqual([
                [SHARED, ImagePackEventType.Stable, {}, "moods"],
                [SHARED, ImagePackEventType.Unstable, {}, "moods"],
                [SHARED, EventType.RoomJoinRules, { join_rule: "invite" }, ""],
            ]);
            expect(test.client.leave).toHaveBeenCalledWith(SHARED);
            expect(test.client.uploadContent).not.toHaveBeenCalled();
        });

        it("keeps a deleted shared pack deleted when its room can't be closed", async () => {
            sharedRoom("public", packEvent(SHARED, "moods", naming(SNAPSHOT)));
            vi.mocked(test.client.leave).mockRejectedValueOnce(new Error("offline"));

            await expect(writer.deletePack(SHARED, "moods")).resolves.toBeUndefined();
        });

        it("adds new packs to the private pack room, never to a shared one", async () => {
            sharedRoom("public");
            packRoom();

            expect((await writer.getOrCreatePackRoom()).roomId).toBe(PACK_ROOM);
        });

        it("names the servers and snapshot of a public pack it copies, so stickers from the copy name the original", async () => {
            packRoom();
            makeRoom(test, OTHER, {
                creator: "@ana:elsewhere.org",
                joinRule: "public",
                state: [
                    stateEvent(OTHER, EventType.RoomMember, "@ana:elsewhere.org", { membership: "join" }),
                    stateEvent(OTHER, EventType.RoomMember, ME, { membership: "join" }),
                    stateEvent(OTHER, EventType.RoomPowerLevels, "", { users: { "@ana:elsewhere.org": 100 } }),
                    packEvent(OTHER, "moods", naming(SNAPSHOT)),
                ],
            });

            await writer.copyPack(packAt(OTHER, "moods"));

            const meta = (sent()[0][2] as { pack: Record<string, unknown> }).pack;
            expect(meta[PACK_SNAPSHOT_FIELD]).toBeUndefined();
            expect(meta[PACK_SOURCE_FIELD]).toEqual({
                "room_id": OTHER,
                "state_key": "moods",
                "via": ["elsewhere.org", "example.org"],
                "dev.hloth.telement.snapshot": SNAPSHOT,
            });
        });

        it("names the servers and snapshot of a pack it copies from its snapshot", async () => {
            packRoom();
            const store = ImagePackStore.of(test.client);
            const pack = store.packFromSnapshot(
                { roomId: OTHER, stateKey: "moods", via: ["elsewhere.org"], content: moods },
                SNAPSHOT,
            )!;
            store.destroy();

            await writer.copyPack(pack);

            expect((sent()[0][2] as { pack: Record<string, unknown> }).pack[PACK_SOURCE_FIELD]).toEqual({
                "room_id": OTHER,
                "state_key": "moods",
                "via": ["elsewhere.org"],
                "dev.hloth.telement.snapshot": SNAPSHOT,
            });
        });

        it("names only the room of a pack it copies from a private room", async () => {
            packRoom();
            makeRoom(test, OTHER, { state: [packEvent(OTHER, "moods", moods)] });

            await writer.copyPack(packAt(OTHER, "moods"));

            expect((sent()[0][2] as { pack: Record<string, unknown> }).pack[PACK_SOURCE_FIELD]).toEqual({
                room_id: OTHER,
                state_key: "moods",
            });
        });
    });
});

describe("stickerShortcode", () => {
    it("names a sticker after its first emoji, numbering it when taken", () => {
        expect(stickerShortcode(["😺", "👋"], new Set())).toBe("smiley_cat");
        expect(stickerShortcode(["😺"], new Set(["smiley_cat", "smiley_cat_2"]))).toBe("smiley_cat_3");
        expect(stickerShortcode(["👍🏽"], new Set())).toMatch(/^[A-Za-z0-9_-]+$/);
    });

    it("makes up a name for a sticker without emoji", () => {
        expect(stickerShortcode([], new Set())).toMatch(/^sticker_[a-z0-9]{6}$/);
    });
});

describe("packStateKey", () => {
    it("makes a safe key from the pack's name, with a random part", () => {
        expect(packStateKey("Ça va, Cats!")).toMatch(/^ca-va-cats-[a-z0-9]{6}$/);
        expect(packStateKey("Котики")).toMatch(/^pack-[a-z0-9]{6}$/);
        expect(packStateKey("A".repeat(100))).toMatch(/^a{40}-[a-z0-9]{6}$/);
        expect(packStateKey("Cats")).not.toBe(packStateKey("Cats"));
    });
});
