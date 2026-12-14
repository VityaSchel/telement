/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Room } from "matrix-js-sdk/src/matrix";
import { mkEvent } from "test-utils";

import SettingsStore from "../../../settings/SettingsStore";
import { SettingLevel } from "../../../settings/SettingLevel";
import { TimelineRenderingType } from "../../../contexts/RoomContext";
import { type ComposerMessage } from "../../../telement/stickers/messageEmoji";
import { ImagePackStore } from "../../../telement/stickers/ImagePackStore";
import { ImagePackRoomType } from "../../../telement/stickers/imagePackRoom";
import { ImagePackRoomsEventType } from "../../../telement/stickers/imagePackEvents";
import {
    FAVORITE_STICKERS_EVENT_TYPE,
    RECENT_STICKERS_EVENT_TYPE,
} from "../../../telement/stickers/stickerCollections";
import { sendSticker } from "../../../telement/stickers/sendSticker";
import { setComposerReply } from "../../../telement/composer/composerReplies";
import {
    makeRoom,
    packEvent,
    setAccountData,
    setUpStickerTestClient,
    type StickerTestClient,
    updateRoomState,
} from "../../../telement/stickers/__mocks__/stickerTestClient";
import { StickerSuggestionsViewModel, type StickerSuggestionsViewModelProps } from "./StickerSuggestionsViewModel";

vi.mock("../../../telement/stickers/sendSticker", () => ({ sendSticker: vi.fn(() => Promise.resolve({})) }));

const CHAT = "!chat:example.org";
const MINE = "!mine:example.org";

const url = (code: string): string => `mxc://example.org/${code}`;

const sticker = (code: string, emoji: string[]): object => ({
    url: url(code),
    body: emoji[0],
    info: { "dev.hloth.telement.emoji": emoji },
});

const pack = (name: string, images: Record<string, object>): object => ({
    images,
    pack: { display_name: name, usage: ["sticker"] },
});

/** The plain composer's parts for a text typed as it is. */
const typed = (text: string): ComposerMessage => ({ kind: "parts", parts: [{ type: "plain", text }] });

describe("StickerSuggestionsViewModel", () => {
    let test: StickerTestClient;
    let chat: Room;
    let vm: StickerSuggestionsViewModel;
    const onSent = vi.fn();

    const createVm = (props: Partial<StickerSuggestionsViewModelProps> = {}): StickerSuggestionsViewModel => {
        vm = new StickerSuggestionsViewModel({
            client: test.client,
            room: chat,
            timelineRenderingType: TimelineRenderingType.Room,
            onSent,
            ...props,
        });
        return vm;
    };

    /** The stickers suggested for a message, by the codes of their images. */
    const suggestedFor = (message: ComposerMessage | null): string[] => {
        vm.setMessage(message);
        return vm.getSnapshot().stickers.map((item) => item.id.replace(url(""), ""));
    };

    beforeEach(() => {
        test = setUpStickerTestClient();
        chat = makeRoom(test, CHAT, {
            name: "Weekend hikes",
            state: [packEvent(CHAT, "laughs", pack("Room laughs", { roomjoy: sticker("roomjoy", ["😂"]) }))],
        });
        makeRoom(test, MINE, {
            type: ImagePackRoomType.Unstable,
            state: [
                packEvent(
                    MINE,
                    "moods",
                    pack("Moods", {
                        joy: sticker("joy", ["😂"]),
                        cat: sticker("cat", ["😺"]),
                        catjoy: sticker("catjoy", ["😂", "😺"]),
                        heart: sticker("heart", ["❤️"]),
                        thumbs: sticker("thumbs", ["👍"]),
                        coder: sticker("coder", ["👩‍💻"]),
                    }),
                ),
            ],
        });
        setAccountData(test, ImagePackRoomsEventType.Stable, { rooms: { [MINE]: { moods: {} } } });
        setAccountData(test, FAVORITE_STICKERS_EVENT_TYPE, { stickers: [sticker("favjoy", ["😂"])] });
        setAccountData(test, RECENT_STICKERS_EVENT_TYPE, { stickers: [sticker("cat", ["😺"])] });
        createVm();
    });

    afterEach(async () => {
        vm?.dispose();
        ImagePackStore.of(test.client).destroy();
        setComposerReply(CHAT, null);
        setComposerReply(CHAT, "$root");
        vi.mocked(sendSticker).mockClear();
        onSent.mockReset();
        await SettingsStore.setValue("Stickers.suggestByEmoji", null, SettingLevel.DEVICE, null);
    });

    it("suggests nothing until there is a message", () => {
        expect(vm.getSnapshot()).toMatchObject({ stickers: [], selectedId: null });
        expect(suggestedFor(null)).toEqual([]);
        expect(suggestedFor(typed(""))).toEqual([]);
    });

    it("suggests the stickers carrying an emoji typed alone: favorites, recent, this room's packs, then the user's", () => {
        expect(suggestedFor(typed("😂"))).toEqual(["favjoy", "roomjoy", "catjoy", "joy"]);
        expect(vm.getSnapshot().stickers[2]).toMatchObject({ label: "😂 😺", src: expect.stringContaining("catjoy") });
        // A sticker among the recent ones and in a pack shows once
        expect(suggestedFor(typed("😺"))).toEqual(["cat", "catjoy"]);
    });

    it("counts an emoji with its presentation selector, skin tone or ZWJ sequence as one, and matches it without them", () => {
        expect(suggestedFor(typed("❤️"))).toEqual(["heart"]);
        expect(suggestedFor(typed("👍\uFE0F"))).toEqual(["thumbs"]);
        expect(suggestedFor(typed("👍🏽"))).toEqual(["thumbs"]);
        expect(suggestedFor(typed("👩‍💻"))).toEqual(["coder"]);
        expect(suggestedFor(typed("👩🏽‍💻"))).toEqual(["coder"]);
    });

    it("suggests for several emoji, those carrying more of them first, with spaces between them left out", () => {
        expect(suggestedFor(typed("😂😂"))).toEqual(["favjoy", "roomjoy", "catjoy", "joy"]);
        expect(suggestedFor(typed("😺😂"))).toEqual(["catjoy", "favjoy", "cat", "roomjoy", "joy"]);
        expect(suggestedFor(typed(" 😺 😂\n"))).toEqual(["catjoy", "favjoy", "cat", "roomjoy", "joy"]);
        expect(suggestedFor(typed("😂🤷"))).toEqual(["favjoy", "roomjoy", "catjoy", "joy"]);
    });

    it("suggests nothing when the message holds any other text", () => {
        expect(suggestedFor(typed("lol 😂"))).toEqual([]);
        expect(suggestedFor(typed("😂!"))).toEqual([]);
        expect(suggestedFor(typed("lol"))).toEqual([]);
        expect(suggestedFor(typed(":joy:"))).toEqual([]);
        expect(suggestedFor(typed("🤷"))).toEqual([]);
    });

    it("reads the plain composer's emoji parts, and suggests nothing beside a pill", () => {
        expect(
            suggestedFor({
                kind: "parts",
                parts: [
                    { type: "emoji", text: "😂" },
                    { type: "plain", text: " " },
                    { type: "emoji", text: "😂" },
                ],
            }),
        ).toEqual(["favjoy", "roomjoy", "catjoy", "joy"]);
        expect(
            suggestedFor({
                kind: "parts",
                parts: [
                    { type: "user-pill", text: "Alice" },
                    { type: "emoji", text: "😂" },
                ],
            }),
        ).toEqual([]);
        expect(suggestedFor({ kind: "parts", parts: [{ type: "room-pill", text: "😂" }] })).toEqual([]);
        expect(suggestedFor({ kind: "parts", parts: [{ type: "at-room-pill", text: "😂" }] })).toEqual([]);
    });

    it("reads the rich text composer's HTML, its lines and spaces, and suggests nothing beside a mention or formatting", () => {
        expect(suggestedFor({ kind: "html", html: "😂" })).toEqual(["favjoy", "roomjoy", "catjoy", "joy"]);
        expect(suggestedFor({ kind: "html", html: "<p>😂</p><p>😺&nbsp;</p>" })).toHaveLength(5);
        expect(suggestedFor({ kind: "html", html: "<div>😺<br></div>" })).toEqual(["cat", "catjoy"]);
        expect(
            suggestedFor({
                kind: "html",
                html: '<a href="https://matrix.to/#/@alice:example.org" data-mention-type="user">😂</a>&nbsp;😂',
            }),
        ).toEqual([]);
        expect(suggestedFor({ kind: "html", html: "<strong>😂</strong>" })).toEqual([]);
        expect(suggestedFor({ kind: "html", html: "lol 😂" })).toEqual([]);
    });

    it("suggests nothing while the setting is off, and follows it", async () => {
        vm.setMessage(typed("😺"));

        await SettingsStore.setValue("Stickers.suggestByEmoji", null, SettingLevel.DEVICE, false);
        expect(vm.getSnapshot().stickers).toEqual([]);
        expect(suggestedFor(typed("😂"))).toEqual([]);

        await SettingsStore.setValue("Stickers.suggestByEmoji", null, SettingLevel.DEVICE, true);
        expect(vm.getSnapshot().stickers).toHaveLength(4);
    });

    it("follows the packs as they change", () => {
        vm.setMessage(typed("😺"));

        updateRoomState(test, chat, [
            packEvent(CHAT, "laughs", pack("Room laughs", { roomcat: sticker("roomcat", ["😺"]) })),
        ]);

        expect(vm.getSnapshot().stickers.map((item) => item.id)).toEqual([url("cat"), url("roomcat"), url("catjoy")]);
    });

    it("picks a sticker for Enter, and forgets it when the message changes", () => {
        vm.setMessage(typed("😂"));

        vm.select(url("roomjoy"));
        expect(vm.getSnapshot().selectedId).toBe(url("roomjoy"));
        vm.select(url("unknown"));
        expect(vm.getSnapshot().selectedId).toBe(url("roomjoy"));
        // The same message again, as the composer tells of it on every render
        vm.setMessage(typed("😂"));
        expect(vm.getSnapshot().selectedId).toBe(url("roomjoy"));

        vm.setMessage(typed("😂😂"));
        expect(vm.getSnapshot().selectedId).toBeNull();
        vm.select(url("joy"));
        vm.select(null);
        expect(vm.getSnapshot().selectedId).toBeNull();
    });

    it("hides the suggestions when dismissed, until the message changes", () => {
        vm.setMessage(typed("😂"));
        vm.select(url("joy"));

        vm.dismiss();
        expect(vm.getSnapshot()).toMatchObject({ stickers: [], selectedId: null });
        vm.setMessage(typed("😂"));
        expect(vm.getSnapshot().stickers).toEqual([]);

        vm.setMessage(typed("😂😂"));
        expect(vm.getSnapshot().stickers).toHaveLength(4);
    });

    it("sends a sticker where the composer would, as a reply to the message it replies to, in place of the message", () => {
        const reply = mkEvent({ event: true, type: "m.room.message", room: CHAT, user: "@a:example.org", content: {} });
        setComposerReply(CHAT, null, reply);
        vm.setMessage(typed("😂"));

        vm.send(url("catjoy"));

        expect(sendSticker).toHaveBeenCalledWith(
            chat,
            expect.objectContaining({
                url: url("catjoy"),
                body: "😂",
                source: { room_id: MINE, state_key: "moods", shortcode: "catjoy" },
            }),
            { threadId: undefined, replyTo: reply, context: TimelineRenderingType.Room },
        );
        expect(onSent).toHaveBeenCalledTimes(1);
    });

    it("sends in a thread as a reply to the message its composer replies to", () => {
        vm.dispose();
        createVm({ threadId: "$root", timelineRenderingType: TimelineRenderingType.Thread });
        const reply = mkEvent({ event: true, type: "m.room.message", room: CHAT, user: "@a:example.org", content: {} });
        setComposerReply(CHAT, "$root", reply);
        vm.setMessage(typed("😂"));

        vm.send(url("favjoy"));

        expect(sendSticker).toHaveBeenCalledWith(chat, expect.objectContaining({ url: url("favjoy") }), {
            threadId: "$root",
            replyTo: reply,
            context: TimelineRenderingType.Thread,
        });
    });

    it("sends nothing for a sticker it doesn't suggest", () => {
        vm.setMessage(typed("😂"));

        vm.send(url("cat"));

        expect(sendSticker).not.toHaveBeenCalled();
        expect(onSent).not.toHaveBeenCalled();
    });
});
