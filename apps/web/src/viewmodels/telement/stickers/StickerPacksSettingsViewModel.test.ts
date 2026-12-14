/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockPlatformPeg, unmockPlatformPeg } from "test-utils";
import { EventType } from "matrix-js-sdk/src/matrix";

import Modal from "../../../Modal";
import SettingsStore from "../../../settings/SettingsStore";
import { imagePackKey, ImagePackStore } from "../../../telement/stickers/ImagePackStore";
import { ImagePackRoomType } from "../../../telement/stickers/imagePackRoom";
import { ImagePackRoomsEventType, LEGACY_USER_PACK_EVENT_TYPE } from "../../../telement/stickers/imagePackEvents";
import { moveLegacyPack, removeStickerPack } from "../../../telement/stickers/stickerPackActions";
import { openPackEditor } from "../../../telement/stickers/openPackEditor";
import { importStickerZip } from "../../../telement/stickers/importStickerZip";
import { openStickerPackSheet } from "../../../telement/stickers/StickerPackSheet";
import { showShortToast } from "../../../telement/toast/showShortToast";
import { openTelegramImportDialog } from "../../../telement/telegram-import/TelegramImportDialog";
import {
    makeRoom,
    ME,
    packEvent,
    persistAccountData,
    setAccountData,
    setUpStickerTestClient,
    stateEvent,
    type StickerTestClient,
    updateRoomState,
} from "../../../telement/stickers/__mocks__/stickerTestClient";
import { StickerPacksSettingsViewModel } from "./StickerPacksSettingsViewModel";

vi.mock("../../../telement/stickers/openPackEditor", () => ({ openPackEditor: vi.fn() }));
vi.mock("../../../telement/stickers/importStickerZip", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    importStickerZip: vi.fn(() => Promise.resolve()),
}));
vi.mock("../../../telement/stickers/StickerPackSheet", () => ({ openStickerPackSheet: vi.fn() }));
vi.mock("../../../telement/toast/showShortToast");
vi.mock("../../../telement/telegram-import/TelegramImportDialog", () => ({ openTelegramImportDialog: vi.fn() }));
vi.mock("../../../telement/stickers/stickerPackActions", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    removeStickerPack: vi.fn(() => Promise.resolve()),
    moveLegacyPack: vi.fn(() => Promise.resolve({ roomId: "!mine:example.org", stateKey: "moved" })),
}));

const MINE = "!mine:example.org";
const DESIGN = "!design:example.org";
const AWAY = "!away:example.org";

const pack = (name: string, count: number, extra: object = {}): object => ({
    images: Object.fromEntries(
        Array.from({ length: count }, (_, index) => [`s${index}`, { url: `mxc://example.org/${name}-${index}` }]),
    ),
    pack: { display_name: name, ...extra },
});

describe("StickerPacksSettingsViewModel", () => {
    let test: StickerTestClient;
    let vm: StickerPacksSettingsViewModel;

    const createVm = (): StickerPacksSettingsViewModel => {
        vm = new StickerPacksSettingsViewModel({ client: test.client });
        return vm;
    };

    const ids = (): string[] => vm.getSnapshot().packs.map((item) => item.id);
    const item = (name: string) => vm.getSnapshot().packs.find((candidate) => candidate.name === name)!;

    const toasts = (): string[] => vi.mocked(showShortToast).mock.calls.map(([text]) => text);

    beforeEach(() => {
        test = setUpStickerTestClient();
        persistAccountData(test);
        vi.mocked(showShortToast).mockClear();
        makeRoom(test, DESIGN, { name: "Ana", state: [packEvent(DESIGN, "party", pack("Party time", 10))] });
        makeRoom(test, MINE, {
            type: ImagePackRoomType.Unstable,
            state: [
                stateEvent(MINE, EventType.RoomMember, ME, { membership: "join" }),
                packEvent(MINE, "moods", pack("Daily moods", 24)),
                packEvent(MINE, "critters", pack("Critters", 18)),
                packEvent(
                    MINE,
                    "party-copy",
                    pack("Party time", 10, { "dev.hloth.telement.source": { room_id: DESIGN, state_key: "party" } }),
                ),
            ],
        });
        setAccountData(test, ImagePackRoomsEventType.Stable, {
            rooms: {
                [MINE]: {
                    "moods": { "com.enovale.msc4377.order": "0" },
                    "critters": { "com.enovale.msc4377.order": "1" },
                    "party-copy": { "com.enovale.msc4377.order": "2" },
                },
                [DESIGN]: { party: { "com.enovale.msc4377.order": "3" } },
                [AWAY]: { gone: { "com.enovale.msc4377.order": "4" } },
            },
        });
    });

    afterEach(() => {
        vm?.dispose();
        ImagePackStore.of(test.client).destroy();
        vi.restoreAllMocks();
        vi.mocked(removeStickerPack).mockClear();
        vi.mocked(openPackEditor).mockClear();
        vi.mocked(openStickerPackSheet).mockClear();
    });

    it("lists the user's packs in the Stickers tab's order, each with what it is and what can be done", () => {
        createVm();

        expect(vm.getSnapshot().createLabel).toBe("Create a pack");
        // The pack the user has a copy of shows as the copy only
        expect(
            vm
                .getSnapshot()
                .packs.map(({ name, description, action, openable, movable }) => [
                    name,
                    description,
                    action?.label,
                    openable,
                    movable,
                ]),
        ).toEqual([
            ["Daily moods", "24 stickers", "Delete", true, true],
            ["Critters", "18 stickers", "Delete", true, true],
            ["Party time", "10 stickers · From Ana", "Remove", true, true],
            ["Unavailable pack", "This pack is in a room you're not in.", "Remove", false, true],
        ]);
        expect(item("Daily moods").iconSrc).toContain("Daily moods-0");
    });

    it("offers the legacy personal pack at the end until it is moved", async () => {
        setAccountData(test, LEGACY_USER_PACK_EVENT_TYPE, { images: { fox: { url: "mxc://example.org/fox" } } });
        createVm();
        expect(item("From other apps")).toMatchObject({
            description: "1 sticker",
            action: { kind: "move", label: "Move to Telement's packs" },
            movable: false,
        });

        vm.runAction("legacy");
        await vi.waitFor(() => expect(toasts()).toEqual(["Stickers moved to Telement's packs"]));
        expect(moveLegacyPack).toHaveBeenCalledWith(test.client, expect.objectContaining({ key: "legacy" }));

        vi.spyOn(SettingsStore, "getValue").mockImplementation((name) => name === "Stickers.legacyPackMoved");
        setAccountData(test, LEGACY_USER_PACK_EVENT_TYPE, { images: { fox: { url: "mxc://example.org/fox" } } });
        expect(ids()).not.toContain("legacy");
    });

    it("opens a pack the user made in the editor, and the others in the pack preview", () => {
        createVm();

        vm.openPack(item("Daily moods").id);
        expect(openPackEditor).toHaveBeenCalledWith(test.client, { roomId: MINE, stateKey: "moods" });

        vm.openPack(item("Party time").id);
        expect(vi.mocked(openStickerPackSheet).mock.lastCall?.[0]).toEqual({
            client: test.client,
            target: { pack: expect.objectContaining({ key: imagePackKey(MINE, "party-copy") }) },
        });

        vm.openPack(item("Unavailable pack").id);
        expect(openStickerPackSheet).toHaveBeenCalledTimes(1);
    });

    it("opens a pack the user made under the empty state key in the editor", () => {
        updateRoomState(test, test.rooms.get(MINE)!, [packEvent(MINE, "", pack("Default", 1))]);
        setAccountData(test, ImagePackRoomsEventType.Stable, {
            rooms: { [MINE]: { "": { "com.enovale.msc4377.order": "0" } } },
        });
        createVm();

        vm.openPack(item("Default").id);

        expect(openPackEditor).toHaveBeenCalledWith(test.client, { roomId: MINE, stateKey: "" });
    });

    it("creates a pack in the editor", () => {
        createVm().createPack();

        expect(openPackEditor).toHaveBeenCalledWith(test.client);
    });

    it("offers to import a pack from the zip the Telegram bot sends, and imports the zip picked", () => {
        createVm();
        expect(vm.getSnapshot().importBot).toBe("stickerszipbot");
        const zip = new File(["PK"], "Cats_by_x.zip");

        vm.importZip(zip);

        expect(importStickerZip).toHaveBeenCalledWith(test.client, zip);
    });

    it("offers Import from your Telegram account only where the desktop app can sign in to Telegram", async () => {
        const telegramImportAvailability = vi.fn(async () => "notConfigured");
        mockPlatformPeg({ telegramImportAvailability });
        createVm();
        await vi.waitFor(() => expect(telegramImportAvailability).toHaveBeenCalled());
        expect(vm.getSnapshot().accountImport).toBeUndefined();
        vm.dispose();

        telegramImportAvailability.mockResolvedValue("available");
        createVm();
        await vi.waitFor(() => expect(vm.getSnapshot().accountImport).toBe(true));
        vm.importFromAccount();
        expect(openTelegramImportDialog).toHaveBeenCalledWith(test.client);
        unmockPlatformPeg();
    });

    it("removes a copy at once, saying so", async () => {
        createVm();

        vm.runAction(item("Party time").id);
        expect(vm.getSnapshot().busyId).toBe(item("Party time").id);

        await vi.waitFor(() => expect(toasts()).toEqual(["Party time is no longer in your stickers."]));
        expect(removeStickerPack).toHaveBeenCalledWith(
            test.client,
            expect.objectContaining({ key: imagePackKey(MINE, "party-copy") }),
        );
        expect(vm.getSnapshot().busyId).toBeUndefined();
    });

    it("deletes a pack the user made only once they confirm", async () => {
        createVm();
        const createDialog = vi
            .spyOn(Modal, "createDialog")
            .mockReturnValue({ finished: Promise.resolve([false]) } as never);

        vm.runAction(item("Daily moods").id);
        await new Promise((resolve) => setTimeout(resolve));
        expect(createDialog.mock.lastCall?.[1]).toMatchObject({ title: "Delete Daily moods?", button: "Delete pack" });
        expect(removeStickerPack).not.toHaveBeenCalled();

        createDialog.mockReturnValue({ finished: Promise.resolve([true]) } as never);
        vm.runAction(item("Daily moods").id);
        await vi.waitFor(() => expect(removeStickerPack).toHaveBeenCalled());
        await vi.waitFor(() => expect(toasts()).toEqual(["Daily moods is no longer in your stickers."]));
    });

    it("disables a pack it can't read", async () => {
        createVm();

        vm.runAction(item("Unavailable pack").id);

        await vi.waitFor(() => expect(ImagePackStore.of(test.client).isPackEnabled(AWAY, "gone")).toBe(false));
        expect(ids()).not.toContain(imagePackKey(AWAY, "gone"));
    });

    it("says when an action fails", async () => {
        vi.mocked(removeStickerPack).mockRejectedValueOnce(new Error("offline"));
        createVm();

        vm.runAction(item("Party time").id);

        await vi.waitFor(() => expect(toasts()).toEqual(["Couldn't remove the pack"]));
    });

    it("moves a pack, writing every enabled pack's order and showing it until the account data agrees", async () => {
        const writes: Array<() => void> = [];
        vi.mocked(test.client.setAccountData).mockImplementation(
            (type, content) =>
                new Promise((resolve) => {
                    writes.push(() => {
                        setAccountData(test, type, content);
                        resolve({});
                    });
                }),
        );
        createVm();
        const party = item("Party time").id;

        vm.movePack(party, 0);

        expect(vm.getSnapshot().packs.map((entry) => entry.name)).toEqual([
            "Party time",
            "Daily moods",
            "Critters",
            "Unavailable pack",
        ]);
        await vi.waitFor(() => expect(test.client.setAccountData).toHaveBeenCalled());
        const [, content] = vi.mocked(test.client.setAccountData).mock.calls[0];
        expect((content as { rooms: Record<string, Record<string, object>> }).rooms[MINE]).toEqual({
            "party-copy": { "com.enovale.msc4377.order": "0" },
            "moods": { "com.enovale.msc4377.order": "1" },
            "critters": { "com.enovale.msc4377.order": "2" },
        });
        await vi.waitFor(() => expect(writes).toHaveLength(2));
        // Until both lists arrive, the order shown is the one written
        writes[0]();
        expect(ids()[0]).toBe(party);
        writes[1]();
        await vi.waitFor(() => expect(ImagePackStore.of(test.client).getEnabledPacks()[0].stateKey).toBe("party-copy"));
        expect(ids()[0]).toBe(party);
    });

    it("follows the account data's order again once a move lands with a pack removed meanwhile", () => {
        vi.mocked(test.client.setAccountData).mockReturnValue(new Promise(() => {}));
        const enable = (stateKeys: string[]): void => {
            const order = stateKeys.map((key, index) => [key, { "com.enovale.msc4377.order": String(index) }]);
            setAccountData(test, ImagePackRoomsEventType.Stable, { rooms: { [MINE]: Object.fromEntries(order) } });
        };
        const names = (): string[] => vm.getSnapshot().packs.map((entry) => entry.name);
        createVm();

        vm.movePack(item("Critters").id, 0);
        // The move lands as another device removes the other packs
        enable(["critters", "moods"]);
        expect(names()).toEqual(["Critters", "Daily moods"]);

        enable(["moods", "critters"]);
        expect(names()).toEqual(["Daily moods", "Critters"]);
    });

    it("puts the list back and says so when moving fails", async () => {
        vi.mocked(test.client.setAccountData).mockRejectedValue(new Error("offline"));
        createVm();

        vm.movePack(item("Critters").id, 0);
        expect(vm.getSnapshot().packs[0].name).toBe("Critters");

        await vi.waitFor(() => expect(toasts()).toEqual(["Couldn't move the pack"]));
        expect(vm.getSnapshot().packs[0].name).toBe("Daily moods");
    });
});
