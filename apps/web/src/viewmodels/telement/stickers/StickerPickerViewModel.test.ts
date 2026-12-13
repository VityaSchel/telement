/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventType, type Room } from "matrix-js-sdk/src/matrix";
import { mkEvent } from "test-utils";

import SettingsStore from "../../../settings/SettingsStore";
import { SettingLevel } from "../../../settings/SettingLevel";
import { TimelineRenderingType } from "../../../contexts/RoomContext";
import NonUrgentToastStore from "../../../stores/NonUrgentToastStore";
import { ImagePackStore } from "../../../telement/stickers";
import { ImagePackRoomType } from "../../../telement/stickers/imagePackRoom";
import { ImagePackRoomsEventType, LEGACY_USER_PACK_EVENT_TYPE } from "../../../telement/stickers/imagePackEvents";
import {
    FAVORITE_STICKERS_EVENT_TYPE,
    RECENT_STICKERS_EVENT_TYPE,
} from "../../../telement/stickers/stickerCollections";
import { sendSticker } from "../../../telement/stickers/sendSticker";
import { moveLegacyPack } from "../../../telement/stickers/stickerPackActions";
import { openStickerPackSheet } from "../../../telement/stickers/StickerPackSheet";
import {
    makeRoom,
    packEvent,
    setAccountData,
    setUpStickerTestClient,
    stateEvent,
    type StickerTestClient,
} from "../../../telement/stickers/__mocks__/stickerTestClient";
import { openPackEditor } from "../../../telement/stickers/openPackEditor";
import { StickerPickerViewModel, type StickerPickerViewModelProps } from "./StickerPickerViewModel";
import { setComposerReply } from "../../../telement/composer/composerReplies";

vi.mock("../../../telement/stickers/sendSticker", () => ({ sendSticker: vi.fn(() => Promise.resolve({})) }));
vi.mock("../../../telement/stickers/StickerPackSheet", () => ({ openStickerPackSheet: vi.fn() }));
vi.mock("../../../telement/stickers/openPackEditor", () => ({ openPackEditor: vi.fn() }));
vi.mock("../../../telement/stickers/stickerPackActions", async (importOriginal) => ({
    ...(await importOriginal()),
    moveLegacyPack: vi.fn(() => Promise.resolve({ roomId: "!mine:example.org", stateKey: "my-stickers" })),
}));

const CHAT = "!chat:example.org";
const MINE = "!mine:example.org";

const sticker = (code: string, emoji: string, extra: object = {}): object => ({
    url: `mxc://example.org/${code}`,
    body: emoji,
    info: { "dev.hloth.telement.emoji": [emoji], ...extra },
});

const pack = (name: string, images: Record<string, object>, avatar?: string): object => ({
    images,
    pack: { display_name: name, usage: ["sticker"], ...(avatar ? { avatar_url: avatar } : {}) },
});

const entry = (code: string, emoji: string): object => ({
    url: `mxc://example.org/${code}`,
    body: emoji,
    info: { "dev.hloth.telement.emoji": [emoji] },
});

describe("StickerPickerViewModel", () => {
    let test: StickerTestClient;
    let chat: Room;
    let vm: StickerPickerViewModel;
    const onFinished = vi.fn();

    const createVm = (props: Partial<StickerPickerViewModelProps> = {}): StickerPickerViewModel => {
        vm = new StickerPickerViewModel({
            client: test.client,
            room: chat,
            timelineRenderingType: TimelineRenderingType.Room,
            onFinished,
            ...props,
        });
        return vm;
    };

    const toasts = (): string[] =>
        vi.mocked(NonUrgentToastStore.instance.addToast).mock.calls.map(([toast]) => {
            // The toast is a function component rendering its text
            const renderToast = toast as unknown as () => { props: { children: string } };
            return renderToast().props.children;
        });

    beforeEach(() => {
        test = setUpStickerTestClient();
        vi.mocked(test.client.setAccountData).mockImplementation(async (type, content) => {
            setAccountData(test, type, content);
            return {};
        });
        vi.spyOn(NonUrgentToastStore.instance, "addToast");
        chat = makeRoom(test, CHAT, {
            name: "Weekend hikes",
            state: [
                packEvent(CHAT, "trail", pack("Trail days", { tent: sticker("tent", "🏕️") })),
                stateEvent(CHAT, EventType.RoomEncryption, "", { algorithm: "m.megolm.v1.aes-sha2" }),
            ],
        });
        makeRoom(test, MINE, {
            type: ImagePackRoomType.Unstable,
            state: [
                packEvent(
                    MINE,
                    "moods",
                    pack(
                        "Daily moods",
                        { grin: sticker("grin", "😀"), cool: sticker("cool", "😎") },
                        "mxc://example.org/moods-icon",
                    ),
                ),
                packEvent(MINE, "critters", pack("Critters", { cat: sticker("cat", "😺"), fox: sticker("fox", "🦊") })),
            ],
        });
        setAccountData(test, ImagePackRoomsEventType.Stable, { rooms: { [MINE]: { moods: {}, critters: {} } } });
        setAccountData(test, FAVORITE_STICKERS_EVENT_TYPE, { stickers: [entry("cat", "😺")] });
        setAccountData(test, RECENT_STICKERS_EVENT_TYPE, { stickers: [entry("fox", "🦊"), entry("grin", "😀")] });
    });

    afterEach(() => {
        vm?.dispose();
        ImagePackStore.of(test.client).destroy();
        vi.restoreAllMocks();
        vi.mocked(sendSticker).mockClear();
        vi.mocked(openStickerPackSheet).mockClear();
        onFinished.mockReset();
    });

    it("shows the favorites, the recent stickers, this room's packs, then the user's, each with a tab", () => {
        const { sections, tabs, empty } = createVm().getSnapshot();

        expect(sections.map((section) => [section.kind, section.title, section.stickers.map((s) => s.label)])).toEqual([
            ["favorites", "Favorites", ["😺"]],
            ["recent", "Recent", ["🦊", "😀"]],
            ["pack", "Trail days", ["🏕️"]],
            ["pack", "Critters", ["😺", "🦊"]],
            // A pack's stickers by MSC4389's order, then by shortcode
            ["pack", "Daily moods", ["😎", "😀"]],
        ]);
        expect(tabs.map((tab) => [tab.kind, tab.label])).toEqual([
            ["favorites", "Favorites"],
            ["recent", "Recent"],
            ["pack", "Trail days"],
            ["pack", "Critters"],
            ["pack", "Daily moods"],
        ]);
        expect(tabs[4].iconSrc).toContain("moods-icon");
        expect(sections[0].stickers[0]).toMatchObject({ favorite: true, src: expect.stringContaining("cat") });
        expect(sections[1].stickers[0].favorite).toBe(false);
        expect(empty).toBe(false);
    });

    it("is empty without packs, favorites or recent stickers", () => {
        setAccountData(test, ImagePackRoomsEventType.Stable, { rooms: {} });
        setAccountData(test, FAVORITE_STICKERS_EVENT_TYPE, { stickers: [] });
        setAccountData(test, RECENT_STICKERS_EVENT_TYPE, { stickers: [] });
        chat = makeRoom(test, "!plain:example.org");

        expect(createVm().getSnapshot()).toMatchObject({ empty: true, sections: [], tabs: [] });
    });

    it("shows the first frame of an animated sticker, from its still or else the server", () => {
        setAccountData(test, FAVORITE_STICKERS_EVENT_TYPE, {
            stickers: [
                {
                    url: "mxc://example.org/party",
                    body: "🎉",
                    info: { is_animated: true, thumbnail_url: "mxc://example.org/party-still" },
                },
                { url: "mxc://example.org/gif", body: "🎈", info: { mimetype: "image/gif" } },
                {
                    url: "mxc://example.org/still",
                    body: "🎁",
                    info: { "org.matrix.msc4230.is_animated": false, "mimetype": "image/gif" },
                },
            ],
        });

        const [party, gif, still] = createVm().getSnapshot().sections[0].stickers;

        expect(party.stillSrc).toContain("party-still");
        expect(gif.stillSrc).toBeDefined();
        expect(still.stillSrc).toBeUndefined();
    });

    it("updates when the packs, favorites or recent stickers change", () => {
        createVm();
        const onUpdate = vi.fn();
        vm.subscribe(onUpdate);

        setAccountData(test, RECENT_STICKERS_EVENT_TYPE, { stickers: [] });

        expect(onUpdate).toHaveBeenCalled();
        expect(vm.getSnapshot().sections.map((section) => section.kind)).not.toContain("recent");
    });

    describe("search", () => {
        const found = (query: string): Array<[string, string | undefined, string[]]> => {
            vm.search(query);
            return vm
                .getSnapshot()
                .sections.map((section) => [section.kind, section.title, section.stickers.map((s) => s.label)]);
        };

        it("finds stickers by the emoji typed, each once and without a header", () => {
            createVm();

            expect(found("😺")).toEqual([["results", undefined, ["😺"]]]);
            expect(vm.getSnapshot().query).toBe("😺");
        });

        it("finds stickers whose emoji match the words typed, and packs whose name holds them", () => {
            createVm();

            expect(found("fox")).toEqual([["results", undefined, ["🦊"]]]);
            expect(found("critters")).toEqual([["pack", "Critters", ["😺", "🦊"]]]);
        });

        it("finds stickers by their text when they have no emoji", () => {
            setAccountData(test, FAVORITE_STICKERS_EVENT_TYPE, {
                stickers: [{ url: "mxc://example.org/wave", body: "a waving otter", info: {} }],
            });
            createVm();

            expect(found("otter")).toEqual([["results", undefined, ["a waving otter"]]]);
        });

        it("finds nothing, and shows every section again once cleared", () => {
            createVm();

            expect(found("zzzzqx")).toEqual([]);
            expect(found("")).toHaveLength(5);
        });
    });

    it("sends a sticker where the composer would, in its thread and as its reply, and closes the drawer", () => {
        const replyTo = mkEvent({
            event: true,
            type: EventType.RoomMessage,
            room: CHAT,
            user: "@a:example.org",
            content: {},
        });
        createVm({ threadId: "$thread", replyToEvent: replyTo, timelineRenderingType: TimelineRenderingType.Thread });
        const trail = vm.getSnapshot().sections[2];

        vm.send(trail.id, trail.stickers[0].id);

        expect(sendSticker).toHaveBeenCalledWith(
            chat,
            expect.objectContaining({
                url: "mxc://example.org/tent",
                body: "🏕️",
                source: { room_id: CHAT, state_key: "trail", shortcode: "tent" },
            }),
            { threadId: "$thread", replyTo, context: TimelineRenderingType.Thread },
        );
        expect(onFinished).toHaveBeenCalled();
    });

    it("replies to what the composer replies to when a sticker is sent, from the docked drawer", () => {
        const replyTo = mkEvent({
            event: true,
            type: EventType.RoomMessage,
            room: CHAT,
            user: "@a:example.org",
            content: {},
        });
        createVm();
        const trail = vm.getSnapshot().sections[2];
        setComposerReply(CHAT, null, replyTo);

        vm.send(trail.id, trail.stickers[0].id);
        setComposerReply(CHAT, null);
        vm.send(trail.id, trail.stickers[0].id);

        expect(vi.mocked(sendSticker).mock.calls.map(([, , options]) => options?.replyTo)).toEqual([
            replyTo,
            undefined,
        ]);
    });

    it("opens a sticker's pack, closing the drawer, and its sheet sends where the composer would", () => {
        const replyTo = mkEvent({
            event: true,
            type: EventType.RoomMessage,
            room: CHAT,
            user: "@a:example.org",
            content: {},
        });
        createVm({ replyToEvent: replyTo });
        const critters = vm.getSnapshot().sections[3];

        vm.viewPack(critters.id, "fox");

        expect(onFinished).toHaveBeenCalled();
        expect(openStickerPackSheet).toHaveBeenLastCalledWith({
            client: test.client,
            target: { pack: expect.objectContaining({ name: "Critters", roomId: MINE, stateKey: "critters" }) },
            sendTo: { room: chat, threadId: undefined, replyToEvent: replyTo, context: TimelineRenderingType.Room },
        });
    });

    it("finds the pack of a favorite or recent sticker, else shows the sticker alone", () => {
        setAccountData(test, FAVORITE_STICKERS_EVENT_TYPE, {
            stickers: [
                { ...entry("cat", "😺"), source: { room_id: MINE, state_key: "critters", shortcode: "cat" } },
                entry("gone", "👻"),
            ],
        });
        createVm();

        vm.viewPack("favorites", "mxc://example.org/cat");
        expect(vi.mocked(openStickerPackSheet).mock.lastCall?.[0].target).toEqual({
            pack: expect.objectContaining({ name: "Critters" }),
        });

        vm.viewPack("favorites", "mxc://example.org/gone");
        expect(vi.mocked(openStickerPackSheet).mock.lastCall?.[0].target).toEqual({
            sticker: expect.objectContaining({ url: "mxc://example.org/gone" }),
            lookup: { kind: "none" },
        });
    });

    it("opens the pack editor on a new pack from the strip's + and the empty state", () => {
        createVm().createPack();

        expect(openPackEditor).toHaveBeenCalledWith(test.client);
    });

    it("ignores a sticker it doesn't show", () => {
        createVm();

        vm.send("nowhere", "nothing");
        vm.viewPack("nowhere", "nothing");
        vm.toggleFavorite("nowhere", "nothing");
        vm.removeFromRecent("nothing");

        expect(sendSticker).not.toHaveBeenCalled();
        expect(openStickerPackSheet).not.toHaveBeenCalled();
        expect(test.client.setAccountData).not.toHaveBeenCalled();
    });

    it("adds a sticker to the favorites and removes it again, saying so", async () => {
        createVm();
        const moods = vm.getSnapshot().sections[4];

        vm.toggleFavorite(moods.id, moods.stickers.find((s) => s.label === "😎")!.id);
        await vi.waitFor(() => expect(toasts()).toEqual(["Sticker added to favorites"]));
        expect(vm.getSnapshot().sections[0].stickers.map((s) => s.label)).toEqual(["😎", "😺"]);

        vm.toggleFavorite("favorites", vm.getSnapshot().sections[0].stickers[0].id);
        await vi.waitFor(() =>
            expect(toasts()).toEqual(["Sticker added to favorites", "Sticker removed from favorites"]),
        );
    });

    it("removes a sticker from the recent ones", async () => {
        createVm();

        vm.removeFromRecent(vm.getSnapshot().sections[1].stickers[0].id);

        await vi.waitFor(() => expect(vm.getSnapshot().sections[1].stickers.map((s) => s.label)).toEqual(["😀"]));
    });

    it("empties the recent stickers, keeping what else their account data holds, and says so", async () => {
        setAccountData(test, RECENT_STICKERS_EVENT_TYPE, {
            "stickers": [entry("fox", "🦊"), entry("grin", "😀")],
            "org.example.other": true,
        });
        createVm();
        expect(vm.getSnapshot().tabs.map((tab) => tab.id)).toContain("recent");

        vm.clearRecent();

        await vi.waitFor(() => expect(toasts()).toEqual(["Recent stickers cleared"]));
        expect(test.client.setAccountData).toHaveBeenCalledWith(RECENT_STICKERS_EVENT_TYPE, {
            "stickers": [],
            "org.example.other": true,
        });
        expect(vm.getSnapshot().sections.map((section) => section.kind)).not.toContain("recent");
        expect(vm.getSnapshot().tabs.map((tab) => tab.id)).not.toContain("recent");
    });

    it("says when the recent stickers couldn't be emptied", async () => {
        vi.mocked(test.client.setAccountData).mockRejectedValueOnce(new Error("offline"));
        createVm();

        vm.clearRecent();

        await vi.waitFor(() => expect(toasts()).toEqual(["Couldn't clear your recent stickers"]));
        expect(vm.getSnapshot().sections[1].stickers.map((s) => s.label)).toEqual(["🦊", "😀"]);
    });

    it("says once per account, in an encrypted room, that stickers aren't end-to-end encrypted", () => {
        const setValue = vi.spyOn(SettingsStore, "setValue").mockResolvedValue();
        expect(createVm().getSnapshot().showEncryptionNotice).toBe(true);

        vm.dismissEncryptionNotice();

        expect(vm.getSnapshot().showEncryptionNotice).toBe(false);
        expect(setValue).toHaveBeenCalledWith("Stickers.encryptionNoticeDismissed", null, SettingLevel.ACCOUNT, true);
        vm.dispose();
        setAccountData(test, "im.vector.web.settings", { "Stickers.encryptionNoticeDismissed": true });
        expect(createVm().getSnapshot().showEncryptionNotice).toBe(false);
    });

    it("doesn't mention encryption in a room that isn't encrypted", () => {
        chat = makeRoom(test, "!open:example.org");

        expect(createVm().getSnapshot().showEncryptionNotice).toBe(false);
    });

    it("offers to move the legacy personal pack into Telement's packs", async () => {
        setAccountData(test, LEGACY_USER_PACK_EVENT_TYPE, { images: { party: sticker("party", "🎉") } });
        createVm();
        const legacy = vm.getSnapshot().sections.at(-1)!;
        expect(legacy).toMatchObject({ title: "From other apps", action: "Move to Telement's packs" });

        vm.runSectionAction(legacy.id);
        vm.runSectionAction("favorites");

        await vi.waitFor(() => expect(toasts()).toEqual(["Stickers moved to Telement's packs"]));
        expect(moveLegacyPack).toHaveBeenCalledTimes(1);
        expect(moveLegacyPack).toHaveBeenCalledWith(
            test.client,
            expect.objectContaining({ source: "legacy" }),
            "My stickers",
        );
    });

    it("plays animated stickers as the loop setting and the system's reduced motion say", () => {
        const getValue = SettingsStore.getValue.bind(SettingsStore);
        let loop = true;
        vi.spyOn(SettingsStore, "getValue").mockImplementation((name, ...rest) =>
            name === "Stickers.loopAnimated" ? loop : getValue(name, ...rest),
        );
        let reducedMotion = false;
        vi.spyOn(window, "matchMedia").mockImplementation(
            (query) =>
                ({
                    matches: reducedMotion && query.includes("reduce"),
                    addEventListener: vi.fn(),
                    removeEventListener: vi.fn(),
                }) as unknown as MediaQueryList,
        );

        expect(createVm().getSnapshot().animation).toBe("loop");
        vm.dispose();
        loop = false;
        expect(createVm().getSnapshot().animation).toBe("hover");
        vm.dispose();
        reducedMotion = true;
        expect(createVm().getSnapshot().animation).toBe("still");
    });
});
