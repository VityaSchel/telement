/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventType, JoinRule, type MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";
import { mkEvent } from "test-utils";

import dis from "../../dispatcher/dispatcher";
import SettingsStore from "../../settings/SettingsStore";
import { TimelineRenderingType } from "../../contexts/RoomContext";
import { LOCAL_ROOM_ID_PREFIX, LocalRoom } from "../../models/LocalRoom";
import { buildStickerContent, sendSticker } from "./sendSticker";
import { RECENT_STICKERS_EVENT_TYPE, type StickerEntry } from "./stickerCollections";
import { ImagePackRoomType } from "./imagePackRoom";
import { ImagePackStore } from "./ImagePackStore";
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

const ROOM = "!chat:example.org";
const ALICE = "@alice:example.org";

const sticker: StickerEntry = {
    url: "mxc://example.org/cat",
    body: "😺",
    info: { "w": 256, "h": 256, "mimetype": "image/webp", "size": 48400, "dev.hloth.telement.emoji": ["😺"] },
};

describe("sendSticker", () => {
    let test: StickerTestClient;
    let room: Room;

    const message = (content: object = { msgtype: "m.text", body: "Hi" }): MatrixEvent =>
        mkEvent({ event: true, type: EventType.RoomMessage, room: ROOM, user: ALICE, id: "$message", content });

    beforeEach(() => {
        test = setUpStickerTestClient();
        room = makeRoom(test, ROOM);
        vi.mocked(test.client.setAccountData).mockImplementation(async (type, content) => {
            setAccountData(test, type, content);
            return {};
        });
        vi.mocked(test.client.sendEvent).mockResolvedValue({ event_id: "$sent" });
        vi.spyOn(dis, "dispatch");
        vi.spyOn(SettingsStore, "getValue");
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("sends the sticker's body and info, its own image as thumbnail, and no mentions", async () => {
        await sendSticker(room, sticker);

        expect(test.client.sendEvent).toHaveBeenCalledWith(ROOM, null, EventType.Sticker, {
            "body": "😺",
            "url": "mxc://example.org/cat",
            "info": {
                "w": 256,
                "h": 256,
                "mimetype": "image/webp",
                "size": 48400,
                "dev.hloth.telement.emoji": ["😺"],
                "thumbnail_url": "mxc://example.org/cat",
                "thumbnail_info": { w: 256, h: 256, mimetype: "image/webp", size: 48400 },
            },
            "m.mentions": {},
        });
        expect(dis.dispatch).toHaveBeenCalledWith({ action: "message_sent" });
        expect(dis.dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ action: "reply_to_event" }));
    });

    it("puts the sticker first among the recent ones", async () => {
        await sendSticker(room, sticker);
        await Promise.resolve();

        expect(test.accountData.get(RECENT_STICKERS_EVENT_TYPE)?.getContent()).toEqual({ stickers: [sticker] });
    });

    it("sends the shortcode when the sticker has no text", () => {
        const content = buildStickerContent(room, {
            ...sticker,
            body: "",
            source: { room_id: "!gone:example.org", state_key: "cats", shortcode: "cat_wave" },
        });

        expect(content.body).toBe("cat_wave");
    });

    it("fills in a missing size from the image as loaded, so other clients don't guess", () => {
        const content = buildStickerContent(
            room,
            { url: sticker.url, body: "", info: {} },
            {
                loadedSize: { width: 600, height: 400 },
            },
        );

        expect(content.info).toMatchObject({ w: 256, h: 171, thumbnail_info: { w: 256, h: 171 } });
    });

    it("sends both animated flags, and keeps an animated sticker's own still or none", () => {
        const animated = buildStickerContent(room, {
            ...sticker,
            info: { "mimetype": "image/gif", "org.matrix.msc4230.is_animated": true },
        });
        expect(animated.info).toEqual({
            "mimetype": "image/gif",
            "is_animated": true,
            "org.matrix.msc4230.is_animated": true,
        });

        const withStill = buildStickerContent(room, {
            ...sticker,
            info: { is_animated: true, thumbnail_url: "mxc://example.org/still", thumbnail_info: { w: 128 } },
        });
        expect(withStill.info).toEqual({
            "is_animated": true,
            "org.matrix.msc4230.is_animated": true,
            "thumbnail_url": "mxc://example.org/still",
            "thumbnail_info": { w: 128 },
        });
    });

    it("sends a video sticker as an m.sticker of its WebM, both animated flags and its still as thumb", async () => {
        const video: StickerEntry = {
            url: "mxc://example.org/dance",
            body: "💃",
            info: {
                "w": 256,
                "h": 150,
                "mimetype": "video/webm",
                "size": 120_000,
                "is_animated": true,
                "org.matrix.msc4230.is_animated": true,
                "thumbnail_url": "mxc://example.org/dance-still",
                "thumbnail_info": { w: 256, h: 150, mimetype: "image/webp", size: 9000 },
                "dev.hloth.telement.emoji": ["💃"],
            },
        };

        await sendSticker(room, video, { replyTo: message() });

        expect(test.client.sendEvent).toHaveBeenCalledWith(ROOM, null, EventType.Sticker, {
            "body": "💃",
            "url": "mxc://example.org/dance",
            "info": video.info,
            "m.mentions": { user_ids: [ALICE] },
            "m.relates_to": { "m.in_reply_to": { event_id: "$message" } },
        });
    });

    it("marks a video sticker from another app as animated, and never makes the video its own thumbnail", () => {
        const content = buildStickerContent(room, {
            url: "mxc://example.org/clip",
            body: "",
            info: { w: 256, h: 256, mimetype: "video/webm" },
        });

        expect(content.info).toEqual({
            "w": 256,
            "h": 256,
            "mimetype": "video/webm",
            "is_animated": true,
            "org.matrix.msc4230.is_animated": true,
        });
    });

    it("sends in a thread, scrolling the thread when the setting asks", async () => {
        vi.mocked(SettingsStore.getValue).mockImplementation((name) => name === "scrollToBottomOnMessageSent");

        await sendSticker(room, sticker, { threadId: "$root" });

        expect(test.client.sendEvent).toHaveBeenCalledWith(ROOM, "$root", EventType.Sticker, expect.anything());
        expect(dis.dispatch).toHaveBeenCalledWith({
            action: "scroll_to_bottom",
            timelineRenderingType: TimelineRenderingType.Thread,
        });
    });

    it("replies to a message, mentioning its sender, and clears the reply being written", async () => {
        await sendSticker(room, sticker, { replyTo: message(), context: TimelineRenderingType.Room });

        expect(vi.mocked(test.client.sendEvent).mock.calls[0][3]).toMatchObject({
            "m.relates_to": { "m.in_reply_to": { event_id: "$message" } },
            "m.mentions": { user_ids: [ALICE] },
        });
        expect(dis.dispatch).toHaveBeenCalledWith({
            action: "reply_to_event",
            event: null,
            context: TimelineRenderingType.Room,
        });
    });

    it("replies within a thread as a real reply, not the thread's fallback", async () => {
        const inThread = message({
            "msgtype": "m.text",
            "body": "Hi",
            "m.relates_to": { rel_type: "m.thread", event_id: "$root" },
        });
        inThread.setThreadId("$root");

        await sendSticker(room, sticker, { threadId: "$root", replyTo: inThread });

        expect(vi.mocked(test.client.sendEvent).mock.calls[0][3]).toMatchObject({
            "m.relates_to": { "m.in_reply_to": { event_id: "$message" }, "is_falling_back": false },
        });
        expect(dis.dispatch).toHaveBeenCalledWith(
            expect.objectContaining({ action: "reply_to_event", context: TimelineRenderingType.Thread }),
        );
    });

    it("sends to a local room once it exists", async () => {
        const localRoom = new LocalRoom(`${LOCAL_ROOM_ID_PREFIX}chat`, test.client, ME);
        test.rooms.set(localRoom.roomId, localRoom);

        const sent = sendSticker(localRoom, sticker);
        await Promise.resolve();

        expect(test.client.sendEvent).not.toHaveBeenCalled();
        expect(dis.dispatch).toHaveBeenCalledWith({ action: "local_room_event", roomId: localRoom.roomId });
        localRoom.afterCreateCallbacks.forEach((callback) => callback("!created:example.org"));
        await sent;
        expect(test.client.sendEvent).toHaveBeenCalledWith(
            "!created:example.org",
            null,
            EventType.Sticker,
            expect.objectContaining({ url: sticker.url }),
        );
    });

    describe("the pack reference (MSC4459)", () => {
        const packRoom = (roomId: string, joinRule: JoinRule): Room =>
            makeRoom(test, roomId, {
                state: [
                    stateEvent(roomId, EventType.RoomJoinRules, "", { join_rule: joinRule }),
                    stateEvent(roomId, EventType.RoomMember, ME, { membership: "join" }),
                    stateEvent(
                        roomId,
                        EventType.RoomMember,
                        "@bob:other.org",
                        { membership: "join" },
                        {
                            sender: "@bob:other.org",
                        },
                    ),
                    stateEvent(roomId, EventType.RoomPowerLevels, "", { users: { [ME]: 100 } }),
                ],
            });
        const fromPack = (roomId: string): StickerEntry => ({
            ...sticker,
            source: { room_id: roomId, state_key: "cats", shortcode: "cat" },
        });

        it.each([JoinRule.Public, JoinRule.Knock, JoinRule.KnockRestricted])(
            "names a pack in a %s room, with servers to join it through",
            (joinRule) => {
                packRoom("!public:example.org", joinRule);

                expect(buildStickerContent(room, fromPack("!public:example.org"))).toMatchObject({
                    "com.beeper.msc4459.image_source_packs": {
                        "mxc://example.org/cat": {
                            room_id: "!public:example.org",
                            via: ["example.org", "other.org"],
                            state_key: "cats",
                            shortcode: "cat",
                        },
                    },
                });
            },
        );

        it.each([JoinRule.Invite, JoinRule.Restricted])("never names a pack in an %s room", (joinRule) => {
            packRoom("!private:example.org", joinRule);

            expect(buildStickerContent(room, fromPack("!private:example.org"))).not.toHaveProperty(
                "com.beeper.msc4459.image_source_packs",
            );
        });

        it("names no pack in a room the user isn't in, whose rules it can't tell", () => {
            expect(buildStickerContent(room, fromPack("!unknown:example.org"))).not.toHaveProperty(
                "com.beeper.msc4459.image_source_packs",
            );
        });

        describe("of a shared pack", () => {
            const SNAPSHOT = "mxc://example.org/snapshot";
            const ORIGINAL = "!original:other.org";
            const MINE = "!mine:example.org";
            const cats = (meta: object = {}): object => ({
                images: { cat: { url: "mxc://example.org/cat" } },
                pack: { display_name: "Cats", ...meta },
            });
            const copyOf = (source: object): void => {
                makeRoom(test, MINE, {
                    type: ImagePackRoomType.Unstable,
                    state: [packEvent(MINE, "cats-copy", cats({ "dev.hloth.telement.source": source }))],
                });
            };
            const reference = (content: object): unknown =>
                (content as Record<string, Record<string, unknown>>)["com.beeper.msc4459.image_source_packs"]?.[
                    "mxc://example.org/cat"
                ];

            afterEach(() => {
                ImagePackStore.of(test.client).destroy();
            });

            it("names the snapshot of a shared pack, which Telement shows the pack from", () => {
                const shared = packRoom("!public:example.org", JoinRule.Public);
                updateRoomState(test, shared, [
                    packEvent(
                        shared.roomId,
                        "cats",
                        cats({ "dev.hloth.telement.snapshot": { url: SNAPSHOT, via: [] } }),
                    ),
                ]);

                expect(reference(buildStickerContent(room, fromPack(shared.roomId)))).toEqual({
                    "room_id": shared.roomId,
                    "via": ["example.org", "other.org"],
                    "state_key": "cats",
                    "shortcode": "cat",
                    "dev.hloth.telement.snapshot": SNAPSHOT,
                });
            });

            it("names the original of a copy of a shared pack, with its servers and snapshot", () => {
                copyOf({
                    "room_id": ORIGINAL,
                    "state_key": "cats",
                    "via": ["other.org"],
                    "dev.hloth.telement.snapshot": SNAPSHOT,
                });

                expect(
                    reference(
                        buildStickerContent(room, {
                            ...sticker,
                            source: { room_id: MINE, state_key: "cats-copy", shortcode: "cat" },
                        }),
                    ),
                ).toEqual({
                    "room_id": ORIGINAL,
                    "via": ["other.org"],
                    "state_key": "cats",
                    "shortcode": "cat",
                    "dev.hloth.telement.snapshot": SNAPSHOT,
                });
            });

            it("names no original that stopped being shared, when the user is in its room", () => {
                packRoom(ORIGINAL, JoinRule.Invite);
                copyOf({ room_id: ORIGINAL, state_key: "cats", via: ["other.org"] });

                const content = buildStickerContent(room, {
                    ...sticker,
                    source: { room_id: MINE, state_key: "cats-copy", shortcode: "cat" },
                });
                expect(content).not.toHaveProperty("com.beeper.msc4459.image_source_packs");
            });

            it("names nothing for a copy of a private pack", () => {
                copyOf({ room_id: ORIGINAL, state_key: "cats" });

                const content = buildStickerContent(room, {
                    ...sticker,
                    source: { room_id: MINE, state_key: "cats-copy", shortcode: "cat" },
                });
                expect(content).not.toHaveProperty("com.beeper.msc4459.image_source_packs");
            });
        });
    });
});
