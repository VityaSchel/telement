/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventType, KnownMembership, Room } from "matrix-js-sdk/src/matrix";

import { imagePackKey, ImagePackStore } from "../../../telement/stickers/ImagePackStore";
import { PackTooLargeError } from "../../../telement/stickers/ImagePackWriter";
import { ImagePackRoomType } from "../../../telement/stickers/imagePackRoom";
import { ImagePackEventType } from "../../../telement/stickers/imagePackEvents";
import { addStickerPack, removeStickerPack } from "../../../telement/stickers/stickerPackActions";
import { openPackEditor } from "../../../telement/stickers/openPackEditor";
import { openStickerPackSheet } from "../../../telement/stickers/StickerPackSheet";
import { showShortToast } from "../../../telement/toast/showShortToast";
import {
    makeRoom,
    ME,
    packEvent,
    setUpStickerTestClient,
    stateEvent,
    type StickerTestClient,
    updateRoomState,
} from "../../../telement/stickers/__mocks__/stickerTestClient";
import { mayEditRoomPacks, RoomStickerPacksViewModel } from "./RoomStickerPacksViewModel";

vi.mock("../../../telement/stickers/openPackEditor", () => ({ openPackEditor: vi.fn() }));
vi.mock("../../../telement/stickers/StickerPackSheet", () => ({ openStickerPackSheet: vi.fn() }));
vi.mock("../../../telement/toast/showShortToast");
vi.mock("../../../telement/stickers/stickerPackActions", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    addStickerPack: vi.fn(() => Promise.resolve({ roomId: "!mine:example.org", stateKey: "copy" })),
    removeStickerPack: vi.fn(() => Promise.resolve()),
}));

const HIKES = "!hikes:example.org";
const MINE = "!mine:example.org";

const trail = {
    images: { tent: { url: "mxc://example.org/tent" }, tree: { url: "mxc://example.org/tree" } },
    pack: { display_name: "Trail days" },
};

describe("RoomStickerPacksViewModel", () => {
    let test: StickerTestClient;
    let hikes: Room;
    let vm: RoomStickerPacksViewModel;

    /** The room with its packs and power levels: the user at `level`, the pack events at `state_default`. */
    const hikesAt = (level: number, events: Record<string, number> = {}): Room =>
        makeRoom(test, HIKES, {
            name: "Weekend hikes",
            state: [
                stateEvent(HIKES, EventType.RoomMember, ME, { membership: "join" }),
                stateEvent(HIKES, EventType.RoomPowerLevels, "", { users: { [ME]: level }, state_default: 50, events }),
                packEvent(HIKES, "trail", trail),
                packEvent(HIKES, "empty", { images: {}, pack: { display_name: "Empty" } }),
            ],
        });

    const createVm = (): RoomStickerPacksViewModel => {
        vm = new RoomStickerPacksViewModel({ client: test.client, room: hikes });
        return vm;
    };

    const toasts = (): string[] => vi.mocked(showShortToast).mock.calls.map(([text]) => text);

    /** Gives the user a copy of the room's pack, so that it offers Remove. */
    const makeCopy = (): void => {
        makeRoom(test, MINE, {
            type: ImagePackRoomType.Unstable,
            state: [
                packEvent(MINE, "copy", {
                    ...trail,
                    pack: {
                        "display_name": "Trail days",
                        "dev.hloth.telement.source": { room_id: HIKES, state_key: "trail" },
                    },
                }),
            ],
        });
    };

    beforeEach(() => {
        test = setUpStickerTestClient();
        vi.mocked(showShortToast).mockClear();
    });

    afterEach(() => {
        vm?.dispose();
        ImagePackStore.of(test.client).destroy();
        vi.restoreAllMocks();
        vi.mocked(openPackEditor).mockClear();
        vi.mocked(addStickerPack).mockClear();
        vi.mocked(removeStickerPack).mockClear();
    });

    describe("for whoever may change the room's packs", () => {
        beforeEach(() => {
            hikes = hikesAt(50);
        });

        it("offers Create a pack for this room and Edit on every pack, empty ones too", () => {
            createVm();

            expect(vm.getSnapshot().createLabel).toBe("Create a pack for this room");
            expect(
                vm
                    .getSnapshot()
                    .packs.map(({ name, description, action, openable }) => [name, description, action, openable]),
            ).toEqual([
                ["Empty", "0 stickers", { kind: "edit", label: "Edit" }, false],
                ["Trail days", "2 stickers", { kind: "edit", label: "Edit" }, true],
            ]);
        });

        it("creates a pack in the room and edits one in the pack editor", () => {
            createVm();

            vm.createPack();
            expect(openPackEditor).toHaveBeenCalledWith(test.client, { roomId: HIKES });
            vm.runAction(imagePackKey(HIKES, "trail"));
            expect(openPackEditor).toHaveBeenLastCalledWith(test.client, { roomId: HIKES, stateKey: "trail" });
        });

        it("opens a pack in its preview, unless it has no stickers", () => {
            createVm();

            vm.openPack(imagePackKey(HIKES, "trail"));
            vm.openPack(imagePackKey(HIKES, "empty"));

            expect(openStickerPackSheet).toHaveBeenCalledTimes(1);
            expect(vi.mocked(openStickerPackSheet).mock.lastCall?.[0].target).toEqual({
                pack: expect.objectContaining({ name: "Trail days" }),
            });
        });

        it("becomes read-only when the power levels take the right away", () => {
            createVm();

            updateRoomState(test, hikes, [
                stateEvent(HIKES, EventType.RoomPowerLevels, "", { users: { [ME]: 50 }, state_default: 100 }),
            ]);

            expect(vm.getSnapshot().createLabel).toBeUndefined();
            expect(vm.getSnapshot().packs.map((pack) => pack.name)).toEqual(["Trail days"]);
        });

        it("still follows the power levels once a gappy sync replaces the room's state", () => {
            // With timeline support, as the app's client has it, a reset keeps the old timeline and its state
            const room = new Room(HIKES, test.client, ME, { timelineSupport: true });
            room.currentState.setStateEvents(
                [...hikes.currentState.events.values()].flatMap((byKey) => [...byKey.values()]),
            );
            room.updateMyMembership(KnownMembership.Join);
            test.rooms.set(HIKES, room);
            hikes = room;
            createVm();
            const before = hikes.currentState;

            hikes.resetLiveTimeline("back", "forward");
            expect(hikes.currentState).not.toBe(before);
            updateRoomState(test, hikes, [
                stateEvent(HIKES, EventType.RoomPowerLevels, "", { users: { [ME]: 50 }, state_default: 100 }),
            ]);

            expect(vm.getSnapshot().createLabel).toBeUndefined();
        });
    });

    describe("for a member who may not change them", () => {
        beforeEach(() => {
            hikes = hikesAt(0);
        });

        it("lists the packs with stickers with Add to my stickers, and adds a copy, saying so", async () => {
            createVm();
            expect(vm.getSnapshot().createLabel).toBeUndefined();
            expect(vm.getSnapshot().packs).toEqual([
                expect.objectContaining({ name: "Trail days", action: { kind: "add", label: "Add to my stickers" } }),
            ]);

            vm.runAction(imagePackKey(HIKES, "trail"));

            expect(vm.getSnapshot().busyId).toBe(imagePackKey(HIKES, "trail"));
            await vi.waitFor(() => expect(toasts()).toEqual(["Trail days has been added to your stickers."]));
            expect(addStickerPack).toHaveBeenCalledWith(test.client, expect.objectContaining({ stateKey: "trail" }));
            expect(vm.getSnapshot().busyId).toBeUndefined();
            expect(openPackEditor).not.toHaveBeenCalled();
        });

        it("offers Remove once the member has a copy", async () => {
            makeCopy();
            createVm();
            expect(vm.getSnapshot().packs[0].action).toEqual({ kind: "remove", label: "Remove" });

            vm.runAction(imagePackKey(HIKES, "trail"));

            await vi.waitFor(() => expect(toasts()).toEqual(["Trail days is no longer in your stickers."]));
            expect(removeStickerPack).toHaveBeenCalled();
        });

        it.each([
            ["fails", new Error("offline"), "Couldn't add the pack"],
            ["is refused as too large", new PackTooLargeError(70_000), "This pack is too large to add"],
        ])("says when adding %s", async (_, error, text) => {
            vi.mocked(addStickerPack).mockRejectedValueOnce(error);
            createVm();

            vm.runAction(imagePackKey(HIKES, "trail"));

            await vi.waitFor(() => expect(toasts()).toEqual([text]));
        });

        it("says when removing fails", async () => {
            vi.mocked(removeStickerPack).mockRejectedValueOnce(new Error("offline"));
            makeCopy();
            createVm();

            vm.runAction(imagePackKey(HIKES, "trail"));

            await vi.waitFor(() => expect(toasts()).toEqual(["Couldn't remove the pack"]));
        });

        it("says the room has no packs when it has none with stickers", () => {
            hikes = makeRoom(test, HIKES, {
                state: [stateEvent(HIKES, EventType.RoomMember, ME, { membership: "join" })],
            });
            createVm();

            expect(vm.getSnapshot()).toMatchObject({ packs: [], emptyText: "This room has no sticker packs." });
        });
    });

    it("lets whoever may send either of the pack events change the packs", () => {
        hikes = hikesAt(50, { [ImagePackEventType.Stable]: 100 });
        expect(mayEditRoomPacks(hikes, ME)).toBe(true);

        hikes = hikesAt(50, { [ImagePackEventType.Stable]: 100, [ImagePackEventType.Unstable]: 100 });
        expect(mayEditRoomPacks(hikes, ME)).toBe(false);
    });
});
