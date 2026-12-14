/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventType } from "matrix-js-sdk/src/matrix";

import SettingsStore from "../../settings/SettingsStore";
import { SettingLevel } from "../../settings/SettingLevel";
import { ImagePackEventType, ImagePackRoomsEventType, LEGACY_USER_PACK_EVENT_TYPE } from "./imagePackEvents";
import { ImagePackRoomType } from "./imagePackRoom";
import { type ImagePack, ImagePackStore } from "./ImagePackStore";
import { addStickerPack, moveLegacyPack, removeStickerPack } from "./stickerPackActions";
import {
    makeRoom,
    ME,
    packEvent,
    persistAccountData,
    setAccountData,
    setUpStickerTestClient,
    stateEvent,
    type StickerTestClient,
} from "./__mocks__/stickerTestClient";

const MINE = "!mine:example.org";
const HIKES = "!hikes:example.org";

const pack = (name: string, extra: object = {}): object => ({
    images: { [name.toLowerCase()]: { url: `mxc://example.org/${name.toLowerCase()}` } },
    pack: { display_name: name, ...extra },
});

describe("sticker pack actions", () => {
    let test: StickerTestClient;
    let store: ImagePackStore;

    const offered = (roomId: string, name: string): ImagePack =>
        store.getStickerPacks(HIKES).find((candidate) => candidate.roomId === roomId && candidate.name === name)!;

    const sentTo = (): Array<[string, string, string]> =>
        vi
            .mocked(test.client.sendStateEvent)
            .mock.calls.map(([roomId, type, content, stateKey]) => [
                roomId,
                `${type} ${JSON.stringify(content)}`,
                stateKey!,
            ]);

    beforeEach(() => {
        test = setUpStickerTestClient();
        store = ImagePackStore.of(test.client);
        persistAccountData(test);
        makeRoom(test, MINE, {
            type: ImagePackRoomType.Unstable,
            state: [
                stateEvent(MINE, EventType.RoomMember, ME, { membership: "join" }),
                stateEvent(MINE, EventType.RoomPowerLevels, "", { users: { [ME]: 100 }, state_default: 100 }),
                packEvent(MINE, "moods", pack("Moods")),
                packEvent(
                    MINE,
                    "trail-copy",
                    pack("Trail", { "dev.hloth.telement.source": { room_id: HIKES, state_key: "trail" } }),
                ),
            ],
        });
        makeRoom(test, HIKES, {
            state: [
                packEvent(HIKES, "trail", pack("Trail")),
                packEvent(HIKES, "lake", pack("Lake")),
                packEvent(HIKES, "peaks", pack("Peaks")),
            ],
        });
        setAccountData(test, ImagePackRoomsEventType.Stable, {
            rooms: { [MINE]: { "moods": {}, "trail-copy": {} }, [HIKES]: { lake: {} } },
        });
    });

    afterEach(() => {
        store.destroy();
    });

    it("adds a pack as a copy in the user's pack room", async () => {
        const location = await addStickerPack(test.client, offered(HIKES, "Peaks"));

        expect(location.roomId).toBe(MINE);
        expect(sentTo()[0][1]).toContain(`"dev.hloth.telement.source":{"room_id":"${HIKES}","state_key":"peaks"}`);
    });

    it("deletes a pack the user made and a copy, and deletes the copy of an added pack", async () => {
        await removeStickerPack(test.client, offered(MINE, "Moods"));
        await removeStickerPack(test.client, offered(MINE, "Trail"));
        expect(sentTo()).toEqual([
            [MINE, `${ImagePackEventType.Stable} {}`, "moods"],
            [MINE, `${ImagePackEventType.Unstable} {}`, "moods"],
            [MINE, `${ImagePackEventType.Stable} {}`, "trail-copy"],
            [MINE, `${ImagePackEventType.Unstable} {}`, "trail-copy"],
        ]);
        // The copy comes first, so look the original up by the pack it names
        const named = store.findPackForSticker(
            {
                "url": "mxc://example.org/trail",
                "com.beeper.msc4459.image_source_packs": {
                    "mxc://example.org/trail": { room_id: HIKES, state_key: "trail", shortcode: "trail" },
                },
            },
            HIKES,
        );
        if (named.kind !== "pack") throw new Error("No pack");
        vi.mocked(test.client.sendStateEvent).mockClear();

        await removeStickerPack(test.client, named.pack);

        expect(sentTo()).toEqual([
            [MINE, `${ImagePackEventType.Stable} {}`, "trail-copy"],
            [MINE, `${ImagePackEventType.Unstable} {}`, "trail-copy"],
        ]);
    });

    it("disables a pack another client enabled, and leaves a pack the user hasn't added alone", async () => {
        await removeStickerPack(test.client, offered(HIKES, "Lake"));
        await removeStickerPack(test.client, offered(HIKES, "Peaks"));

        expect(test.client.sendStateEvent).not.toHaveBeenCalled();
        expect(test.accountData.get(ImagePackRoomsEventType.Stable)?.getContent()).toEqual({
            rooms: { [MINE]: { "moods": {}, "trail-copy": {} } },
        });
    });

    it("moves the legacy personal pack into the user's packs and stops offering it", async () => {
        setAccountData(test, LEGACY_USER_PACK_EVENT_TYPE, { images: { party: { url: "mxc://example.org/party" } } });
        const setValue = vi.spyOn(SettingsStore, "setValue").mockResolvedValue();

        await moveLegacyPack(test.client, store.getLegacyPack()!);

        expect(sentTo()[0][1]).toContain(`"display_name":"My stickers"`);
        expect(setValue).toHaveBeenCalledWith("Stickers.legacyPackMoved", null, SettingLevel.ACCOUNT, true);
        expect(test.accountData.get(LEGACY_USER_PACK_EVENT_TYPE)).toBeDefined();
    });
});
