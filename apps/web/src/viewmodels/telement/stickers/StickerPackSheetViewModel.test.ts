/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClientEvent, type Room } from "matrix-js-sdk/src/matrix";
import { copyPlainTextToClipboard } from "@element-hq/element-web-shared-utils";

import Modal from "../../../Modal";
import { TimelineRenderingType } from "../../../contexts/RoomContext";
import NonUrgentToastStore from "../../../stores/NonUrgentToastStore";
import { ImagePackStore, type ImagePack, type StickerEntry } from "../../../telement/stickers";
import { ImagePackRoomType } from "../../../telement/stickers/imagePackRoom";
import {
    type ImagePackContent,
    ImagePackRoomsEventType,
    LEGACY_USER_PACK_EVENT_TYPE,
    SHARED_PACK_ROOM_FIELD,
} from "../../../telement/stickers/imagePackEvents";
import { loadPackSnapshot, type PackSnapshot, PackSnapshotError } from "../../../telement/stickers/packSnapshot";
import { PackTooLargeError } from "../../../telement/stickers/ImagePackWriter";
import { FAVORITE_STICKERS_EVENT_TYPE } from "../../../telement/stickers/stickerCollections";
import { sendSticker } from "../../../telement/stickers/sendSticker";
import {
    addStickerPack,
    moveLegacyPack,
    removeStickerPack,
    sharePack,
    stopSharingPack,
} from "../../../telement/stickers/stickerPackActions";
import { openPackEditor } from "../../../telement/stickers/openPackEditor";
import {
    makeRoom,
    ME,
    packEvent,
    setAccountData,
    setUpStickerTestClient,
    type StickerTestClient,
    updateRoomState,
} from "../../../telement/stickers/__mocks__/stickerTestClient";
import {
    StickerPackSheetViewModel,
    type StickerPackSheetViewModelProps,
    type StickerSheetTarget,
} from "./StickerPackSheetViewModel";

vi.mock("../../../telement/stickers/sendSticker", () => ({ sendSticker: vi.fn(() => Promise.resolve({})) }));
vi.mock("../../../telement/stickers/openPackEditor", () => ({ openPackEditor: vi.fn() }));
vi.mock("../../../telement/stickers/stickerPackActions", () => ({
    addStickerPack: vi.fn(() => Promise.resolve({ roomId: "!mine:example.org", stateKey: "copy" })),
    removeStickerPack: vi.fn(() => Promise.resolve()),
    moveLegacyPack: vi.fn(() => Promise.resolve({ roomId: "!mine:example.org", stateKey: "moved" })),
    sharePack: vi.fn(),
    stopSharingPack: vi.fn(() => Promise.resolve()),
}));
vi.mock("../../../telement/stickers/packSnapshot", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../../telement/stickers/packSnapshot")>()),
    loadPackSnapshot: vi.fn(),
}));
vi.mock("@element-hq/element-web-shared-utils", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@element-hq/element-web-shared-utils")>()),
    copyPlainTextToClipboard: vi.fn(() => Promise.resolve(true)),
}));

const HIKES = "!hikes:example.org";
const MINE = "!mine:example.org";

const pack = (name: string, codes: string[], extra: object = {}): object => ({
    images: Object.fromEntries(
        codes.map((code, order) => [
            code,
            { "url": `mxc://example.org/${code}`, "body": "🙂", "fi.mau.msc4389.order": order },
        ]),
    ),
    pack: { display_name: name, ...extra },
});

const fox: StickerEntry = { url: "mxc://example.org/fox", body: "🦊", info: { "dev.hloth.telement.emoji": ["🦊"] } };

describe("StickerPackSheetViewModel", () => {
    let test: StickerTestClient;
    let hikes: Room;
    let vm: StickerPackSheetViewModel;
    const onFinished = vi.fn();

    const packIn = (roomId: string, stateKey: string): ImagePack =>
        ImagePackStore.of(test.client).getPack(roomId, stateKey)!;

    const createVm = (
        target: StickerSheetTarget,
        props: Partial<StickerPackSheetViewModelProps> = {},
    ): StickerPackSheetViewModel => {
        vm = new StickerPackSheetViewModel({ client: test.client, target, onFinished, ...props });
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
        hikes = makeRoom(test, HIKES, {
            name: "Weekend hikes",
            state: [
                packEvent(HIKES, "trail", pack("Trail days", ["tent", "tree", "lake"])),
                packEvent(HIKES, "peaks", pack("Peaks", ["peak"])),
                packEvent(HIKES, "lake", pack("Lake", ["boat"])),
            ],
        });
        makeRoom(test, MINE, {
            type: ImagePackRoomType.Unstable,
            state: [
                packEvent(MINE, "moods", pack("Daily moods", ["grin"])),
                packEvent(
                    MINE,
                    "peaks-copy",
                    pack("Peaks", ["peak"], { "dev.hloth.telement.source": { room_id: HIKES, state_key: "peaks" } }),
                ),
            ],
        });
        setAccountData(test, ImagePackRoomsEventType.Stable, {
            rooms: { [MINE]: { "moods": {}, "peaks-copy": {} }, [HIKES]: { lake: {} } },
        });
    });

    afterEach(() => {
        vm?.dispose();
        ImagePackStore.of(test.client).destroy();
        vi.restoreAllMocks();
        vi.mocked(addStickerPack).mockClear();
        vi.mocked(removeStickerPack).mockClear();
        vi.mocked(sendSticker).mockClear();
        onFinished.mockReset();
    });

    it("offers to add a copy of a pack the user can read, and says what a copy is", async () => {
        const trail = packIn(HIKES, "trail");
        createVm({ pack: trail });

        expect(vm.getSnapshot()).toMatchObject({
            title: "Trail days",
            action: { kind: "add", label: "Add 3 stickers" },
            note: "Saved to your own packs. Later changes in Weekend hikes won't reach your copy.",
            canEdit: false,
            canDelete: false,
            canSend: false,
            single: undefined,
        });
        expect(vm.getSnapshot().stickers.map((sticker) => sticker.id)).toEqual(["tent", "tree", "lake"]);

        vm.runAction();

        await vi.waitFor(() => expect(onFinished).toHaveBeenCalled());
        expect(addStickerPack).toHaveBeenCalledWith(test.client, trail);
        expect(toasts()).toEqual(["Trail days has been added to your stickers."]);
    });

    it("says why a pack can't be added, and stays open", async () => {
        vi.mocked(addStickerPack).mockRejectedValueOnce(new PackTooLargeError(70_000));
        createVm({ pack: packIn(HIKES, "trail") });

        vm.runAction();

        await vi.waitFor(() => expect(toasts()).toEqual(["This pack is too large to add"]));
        expect(onFinished).not.toHaveBeenCalled();
        expect(vm.getSnapshot().busy).toBe(false);
    });

    it.each([
        ["a pack the user has a copy of", HIKES, "peaks"],
        ["the user's copy", MINE, "peaks-copy"],
        ["a pack another client enabled", HIKES, "lake"],
    ])("offers to remove %s, in red, with no confirmation", async (_, roomId, stateKey) => {
        const shown = packIn(roomId, stateKey);
        createVm({ pack: shown });
        expect(vm.getSnapshot().action).toEqual({ kind: "remove", label: "Remove 1 sticker" });
        expect(vm.getSnapshot().note).toBeUndefined();

        vm.runAction();

        await vi.waitFor(() => expect(onFinished).toHaveBeenCalled());
        expect(removeStickerPack).toHaveBeenCalledWith(test.client, shown);
        expect(toasts()).toEqual([`${shown.name} is no longer in your stickers.`]);
    });

    it("offers a pack the user made Edit pack, which opens the editor in place of the sheet", () => {
        createVm({ pack: packIn(MINE, "moods") });
        expect(vm.getSnapshot()).toMatchObject({ action: undefined, canEdit: true });

        vm.editPack();

        expect(onFinished).toHaveBeenCalled();
        expect(openPackEditor).toHaveBeenCalledWith(test.client, { roomId: MINE, stateKey: "moods" });
    });

    it("offers a pack the user made Delete pack, which asks first", async () => {
        const moods = packIn(MINE, "moods");
        const finished = { finished: Promise.resolve([true]) };
        const createDialog = vi.spyOn(Modal, "createDialog").mockReturnValue(finished as never);
        createVm({ pack: moods });
        expect(vm.getSnapshot()).toMatchObject({ action: undefined, canDelete: true });

        vm.deletePack();

        expect(createDialog).toHaveBeenCalledWith(expect.anything(), {
            title: "Delete Daily moods?",
            ariaLabel: "Delete Daily moods?",
            description:
                "This deletes the pack and its 1 sticker on all your devices. Stickers you already sent stay in their chats.",
            button: "Delete pack",
            danger: true,
        });
        await vi.waitFor(() => expect(removeStickerPack).toHaveBeenCalledWith(test.client, moods));
        await vi.waitFor(() => expect(onFinished).toHaveBeenCalled());
    });

    it("deletes nothing when the user changes their mind", async () => {
        vi.spyOn(Modal, "createDialog").mockReturnValue({ finished: Promise.resolve([false]) } as never);
        createVm({ pack: packIn(MINE, "moods") });

        vm.deletePack();
        await Promise.resolve();

        expect(removeStickerPack).not.toHaveBeenCalled();
    });

    it("offers to move the legacy personal pack", async () => {
        setAccountData(test, LEGACY_USER_PACK_EVENT_TYPE, { images: { party: { url: "mxc://example.org/party" } } });
        createVm({ pack: ImagePackStore.of(test.client).getLegacyPack()! });
        expect(vm.getSnapshot()).toMatchObject({
            title: "From other apps",
            action: { kind: "move", label: "Move to Telement's packs" },
        });

        vm.runAction();

        await vi.waitFor(() => expect(moveLegacyPack).toHaveBeenCalled());
        expect(moveLegacyPack).toHaveBeenCalledWith(test.client, expect.anything(), "My stickers");
    });

    it("follows the pack as it changes: added elsewhere, it offers Remove", () => {
        createVm({ pack: packIn(HIKES, "trail") });

        updateRoomState(test, test.rooms.get(MINE)!, [
            packEvent(
                MINE,
                "trail-copy",
                pack("Trail days", ["tent"], { "dev.hloth.telement.source": { room_id: HIKES, state_key: "trail" } }),
            ),
        ]);

        expect(vm.getSnapshot().action?.kind).toBe("remove");
    });

    it("sends a sticker clicked to the chat it was opened from, and closes", () => {
        createVm(
            { pack: packIn(HIKES, "trail") },
            { sendTo: { room: hikes, threadId: "$thread", context: TimelineRenderingType.Thread } },
        );
        expect(vm.getSnapshot().canSend).toBe(true);

        vm.send("tree");

        expect(sendSticker).toHaveBeenCalledWith(
            hikes,
            expect.objectContaining({
                url: "mxc://example.org/tree",
                source: { room_id: HIKES, state_key: "trail", shortcode: "tree" },
            }),
            { threadId: "$thread", replyTo: undefined, context: TimelineRenderingType.Thread },
        );
        expect(onFinished).toHaveBeenCalled();
    });

    describe("a sticker whose pack can't be shown", () => {
        it("asks to ask its sender to share a pack that isn't shared, and offers Add to favorites", async () => {
            createVm({ sticker: fox, lookup: { kind: "none" }, sender: { userId: "@mira:example.org", name: "Mira" } });

            expect(vm.getSnapshot()).toMatchObject({
                title: "Sticker",
                single: {
                    emoji: "🦊",
                    explanation: "This pack isn't shared. Ask Mira to share it.",
                    favorite: false,
                },
                action: undefined,
            });
            expect(vm.getSnapshot().stickers).toHaveLength(1);

            vm.toggleFavorite();

            await vi.waitFor(() => expect(vm.getSnapshot().single?.favorite).toBe(true));
            expect(test.accountData.get(FAVORITE_STICKERS_EVENT_TYPE)?.getContent().stickers).toEqual([fox]);
        });

        it.each([
            ["the user's own sticker", { kind: "none" as const }, ME, "This pack isn't shared.", undefined],
            [
                "a pack in a room the user isn't in",
                { kind: "unreadable" as const, roomId: "!other:example.org", stateKey: "x", via: [] },
                "@mira:example.org",
                "This pack is in a room you're not in.",
                undefined,
            ],
            [
                "a pack outside Matrix",
                { kind: "link" as const, url: "https://t.me/addstickers/foxes" },
                "@mira:example.org",
                "This sticker comes from a pack outside Matrix.",
                "https://t.me/addstickers/foxes",
            ],
        ])("explains %s", (_, lookup, userId, explanation, link) => {
            createVm({ sticker: fox, lookup, sender: { userId, name: "Someone" } });

            expect(vm.getSnapshot().single).toMatchObject({ explanation, link });
        });

        it("sends it from the sheet", () => {
            createVm({ sticker: fox, lookup: { kind: "none" } }, { sendTo: { room: hikes } });

            vm.send(fox.url);

            expect(sendSticker).toHaveBeenCalledWith(hikes, fox, expect.anything());
        });
    });

    it("shows the pack a lookup found", () => {
        const store = ImagePackStore.of(test.client);
        const lookup = store.findPackForSticker({ url: "mxc://example.org/tent" }, HIKES);

        createVm({ sticker: fox, lookup });

        expect(vm.getSnapshot()).toMatchObject({ title: "Trail days", single: undefined });
    });

    describe("sharing", () => {
        const SHARED = "!shared:example.org";
        const SNAPSHOT = "mxc://example.org/snapshot";
        const moodsContent = pack("Daily moods", ["grin"]);
        const sharedRoom = (joinRule: string, snapshot: boolean): Room => {
            const room = makeRoom(test, SHARED, {
                type: ImagePackRoomType.Unstable,
                createContent: { [SHARED_PACK_ROOM_FIELD]: true },
                joinRule,
                state: [
                    packEvent(
                        SHARED,
                        "moods",
                        pack("Daily moods", ["grin"], {
                            ...(snapshot && { "dev.hloth.telement.snapshot": { url: SNAPSHOT, via: ["example.org"] } }),
                        }),
                    ),
                ],
            });
            test.client.emit(ClientEvent.Room, room);
            return room;
        };
        const snapshotOf: PackSnapshot = {
            roomId: SHARED,
            stateKey: "moods",
            via: ["example.org"],
            content: moodsContent as ImagePackContent,
        };

        afterEach(() => {
            vi.mocked(loadPackSnapshot).mockReset();
            vi.mocked(sharePack).mockReset();
            vi.mocked(stopSharingPack).mockClear();
            vi.mocked(copyPlainTextToClipboard).mockClear();
        });

        it("offers to share a pack the user made, asks first, and stays open on the pack where it moved", async () => {
            const moods = packIn(MINE, "moods");
            const createDialog = vi
                .spyOn(Modal, "createDialog")
                .mockReturnValue({ finished: Promise.resolve([true]) } as never);
            vi.mocked(sharePack).mockImplementation(async () => {
                sharedRoom("public", true);
                return { roomId: SHARED, stateKey: "moods" };
            });
            createVm({ pack: moods });
            expect(vm.getSnapshot()).toMatchObject({ canShare: true, canCopyLink: false, canStopSharing: false });

            vm.sharePack();

            expect(createDialog).toHaveBeenCalledWith(expect.anything(), {
                title: "Share Daily moods?",
                ariaLabel: "Share Daily moods?",
                description:
                    "Anyone who gets its link or sees a sticker sent from it can add it. The pack moves into a public " +
                    "room that only you can change, so the pack and your Matrix ID, @me:example.org, become public.",
                button: "Share",
            });
            await vi.waitFor(() => expect(toasts()).toEqual(["Daily moods is shared. Copy its link from the … menu."]));
            expect(sharePack).toHaveBeenCalledWith(test.client, moods);
            expect(onFinished).not.toHaveBeenCalled();
            expect(vm.getSnapshot()).toMatchObject({ canShare: false, canCopyLink: true, canStopSharing: true });
        });

        it("offers nothing more for a pack just shared until it arrives in its new room", async () => {
            vi.spyOn(Modal, "createDialog").mockReturnValue({ finished: Promise.resolve([true]) } as never);
            vi.mocked(sharePack).mockResolvedValue({ roomId: SHARED, stateKey: "moods" });
            createVm({ pack: packIn(MINE, "moods") });

            vm.sharePack();

            await vi.waitFor(() => expect(sharePack).toHaveBeenCalled());
            await vi.waitFor(() =>
                expect(vm.getSnapshot()).toMatchObject({
                    title: "Daily moods",
                    canShare: false,
                    canEdit: false,
                    canDelete: false,
                    busy: false,
                }),
            );

            sharedRoom("public", true);

            expect(vm.getSnapshot()).toMatchObject({ canEdit: true, canCopyLink: true, canStopSharing: true });
        });

        it("shares nothing when the user changes their mind", async () => {
            vi.spyOn(Modal, "createDialog").mockReturnValue({ finished: Promise.resolve([false]) } as never);
            createVm({ pack: packIn(MINE, "moods") });

            vm.sharePack();
            await Promise.resolve();

            expect(sharePack).not.toHaveBeenCalled();
        });

        it("says when a pack couldn't be shared", async () => {
            vi.spyOn(Modal, "createDialog").mockReturnValue({ finished: Promise.resolve([true]) } as never);
            vi.mocked(sharePack).mockRejectedValue(new Error("offline"));
            createVm({ pack: packIn(MINE, "moods") });

            vm.sharePack();

            await vi.waitFor(() => expect(toasts()).toEqual(["Couldn't share the pack"]));
            expect(vm.getSnapshot()).toMatchObject({ canShare: true, busy: false });
        });

        it("copies a shared pack's link, and stops sharing it", async () => {
            sharedRoom("public", true);
            createVm({ pack: packIn(SHARED, "moods") });

            vm.copyLink();

            await vi.waitFor(() => expect(toasts()).toEqual(["Link copied"]));
            expect(copyPlainTextToClipboard).toHaveBeenCalledWith(
                "https://matrix.to/#/!shared:example.org?dev.hloth.telement.snapshot=mxc%3A%2F%2Fexample.org%2Fsnapshot",
            );

            vm.stopSharing();

            await vi.waitFor(() => expect(stopSharingPack).toHaveBeenCalledWith(test.client, packIn(SHARED, "moods")));
            await vi.waitFor(() => expect(toasts()).toContain("Daily moods is no longer shared."));
            expect(onFinished).not.toHaveBeenCalled();
        });

        it("offers to share again a pack whose room stopped being shared", () => {
            sharedRoom("invite", false);
            createVm({ pack: packIn(SHARED, "moods") });

            expect(vm.getSnapshot()).toMatchObject({ canShare: true, canCopyLink: false, canStopSharing: false });
            vm.stopSharing();
            vm.copyLink();
            expect(stopSharingPack).not.toHaveBeenCalled();
            expect(copyPlainTextToClipboard).not.toHaveBeenCalled();
        });

        it("says when a pack couldn't stop being shared", async () => {
            sharedRoom("public", true);
            vi.mocked(stopSharingPack).mockRejectedValueOnce(new Error("offline"));
            createVm({ pack: packIn(SHARED, "moods") });

            vm.stopSharing();

            await vi.waitFor(() => expect(toasts()).toEqual(["Couldn't stop sharing the pack"]));
        });

        it("shows someone's shared pack from the snapshot a sticker names, without joining its room", async () => {
            let resolve!: (snapshot: typeof snapshotOf) => void;
            vi.mocked(loadPackSnapshot).mockReturnValue(new Promise((r) => (resolve = r)));
            const lookup = {
                kind: "unreadable" as const,
                roomId: SHARED,
                stateKey: "moods",
                via: ["example.org"],
                snapshot: SNAPSHOT,
            };
            createVm({ sticker: fox, lookup, sender: { userId: "@mira:example.org", name: "Mira" } });
            expect(vm.getSnapshot()).toMatchObject({ title: "Sticker pack", loading: true });

            resolve(snapshotOf);

            await vi.waitFor(() => expect(vm.getSnapshot().loading).toBe(false));
            expect(loadPackSnapshot).toHaveBeenCalledWith(test.client, SNAPSHOT, {
                url: SNAPSHOT,
                roomId: SHARED,
                stateKey: "moods",
            });
            expect(test.client.joinRoom).not.toHaveBeenCalled();
            expect(vm.getSnapshot()).toMatchObject({
                title: "Daily moods",
                single: undefined,
                action: { kind: "add", label: "Add 1 sticker" },
                note: "Saved to your own packs. Later changes to the pack won't reach your copy.",
                canShare: false,
                canCopyLink: true,
                canStopSharing: false,
            });

            vm.runAction();

            await vi.waitFor(() =>
                expect(addStickerPack).toHaveBeenCalledWith(
                    test.client,
                    expect.objectContaining({ roomId: SHARED, snapshot: { url: SNAPSHOT, via: ["example.org"] } }),
                ),
            );
        });

        it("explains a pack in another room when its snapshot can't be loaded", async () => {
            vi.mocked(loadPackSnapshot).mockRejectedValue(new PackSnapshotError("The snapshot isn't JSON"));
            const lookup = {
                kind: "unreadable" as const,
                roomId: SHARED,
                stateKey: "moods",
                via: [],
                snapshot: SNAPSHOT,
            };
            createVm({ sticker: fox, lookup });

            await vi.waitFor(() =>
                expect(vm.getSnapshot()).toMatchObject({
                    loading: false,
                    single: { explanation: "This pack is in a room you're not in.", favorite: false },
                }),
            );
        });

        it("opens the pack a link names, from its snapshot", async () => {
            vi.mocked(loadPackSnapshot).mockResolvedValue(snapshotOf);

            createVm({ link: { roomId: SHARED, via: ["example.org"], snapshot: SNAPSHOT } });

            await vi.waitFor(() => expect(vm.getSnapshot().title).toBe("Daily moods"));
            expect(loadPackSnapshot).toHaveBeenCalledWith(test.client, SNAPSHOT, { url: SNAPSHOT, roomId: SHARED });
        });

        it("opens the pack itself from a link when the user is in its room", async () => {
            sharedRoom("public", true);
            vi.mocked(loadPackSnapshot).mockResolvedValue(snapshotOf);

            createVm({ link: { roomId: SHARED, via: ["example.org"], snapshot: SNAPSHOT } });

            await vi.waitFor(() =>
                expect(vm.getSnapshot()).toMatchObject({ title: "Daily moods", canStopSharing: true }),
            );
        });

        it("says when a link's pack can't be loaded, without a sticker to show", async () => {
            vi.mocked(loadPackSnapshot).mockRejectedValue(new Error("offline"));

            createVm({ link: { roomId: SHARED, via: [], snapshot: SNAPSHOT } });

            await vi.waitFor(() =>
                expect(vm.getSnapshot()).toMatchObject({
                    title: "Sticker pack",
                    loading: false,
                    stickers: [],
                    single: { emoji: "", explanation: "This pack couldn't be loaded." },
                }),
            );
            expect(vm.getSnapshot().single?.favorite).toBeUndefined();
        });

        it("forgets a snapshot that loads after the sheet closed", async () => {
            let resolve!: (snapshot: typeof snapshotOf) => void;
            vi.mocked(loadPackSnapshot).mockReturnValue(new Promise((r) => (resolve = r)));
            createVm({ link: { roomId: SHARED, via: [], snapshot: SNAPSHOT } });

            vm.dispose();
            resolve(snapshotOf);
            await Promise.resolve();

            expect(vm.getSnapshot().loading).toBe(true);
        });
    });
});
