/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "test-utils-rtl";
import { EventType, type Room } from "matrix-js-sdk/src/matrix";

import MatrixClientContext from "../../contexts/MatrixClientContext";
import { ImagePackStore } from "../stickers/ImagePackStore";
import { ImagePackEventType } from "../stickers/imagePackEvents";
import {
    makeRoom,
    ME,
    packEvent,
    setUpStickerTestClient,
    stateEvent,
    type StickerTestClient,
    updateRoomState,
} from "../stickers/__mocks__/stickerTestClient";
import { RoomStickersSettingsTab } from "./RoomStickersSettingsTab";

const HIKES = "!hikes:example.org";

describe("RoomStickersSettingsTab", () => {
    let test: StickerTestClient;

    const roomAt = (level: number, events: Record<string, number> = {}): Room =>
        makeRoom(test, HIKES, {
            state: [
                stateEvent(HIKES, EventType.RoomMember, ME, { membership: "join" }),
                stateEvent(HIKES, EventType.RoomPowerLevels, "", { users: { [ME]: level }, events }),
                packEvent(HIKES, "trail", {
                    images: { tent: { url: "mxc://example.org/tent" } },
                    pack: { display_name: "Trail days" },
                }),
            ],
        });

    const renderTab = (room: Room) =>
        render(
            <MatrixClientContext.Provider value={test.client}>
                <RoomStickersSettingsTab room={room} />
            </MatrixClientContext.Provider>,
        );

    beforeEach(() => {
        test = setUpStickerTestClient();
    });

    afterEach(() => {
        ImagePackStore.of(test.client).destroy();
        vi.restoreAllMocks();
    });

    it("shows a moderator the room's packs to edit, and where to set who may", () => {
        renderTab(roomAt(50));

        expect(screen.getByText("Packs in this room")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Create a pack for this room" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Edit Trail days" })).toBeInTheDocument();
        expect(
            screen.getByText(
                "Moderators can change this room's packs. Set who can in Roles & permissions. People here see these packs in their Stickers tab while they're in this room.",
            ),
        ).toBeInTheDocument();
    });

    it("shows a member the packs to add, and who may change them", () => {
        const room = roomAt(0, { [ImagePackEventType.Stable]: 100, [ImagePackEventType.Unstable]: 100 });
        renderTab(room);

        expect(screen.queryByRole("button", { name: "Create a pack for this room" })).toBeNull();
        expect(screen.getByRole("button", { name: "Add to my stickers Trail days" })).toBeInTheDocument();
        expect(
            screen.getByText("Admins can change this room's packs. Add one to use it in your other chats too."),
        ).toBeInTheDocument();

        act(() =>
            updateRoomState(test, room, [
                stateEvent(HIKES, EventType.RoomPowerLevels, "", { events: { [ImagePackEventType.Stable]: 20 } }),
            ]),
        );
        expect(
            screen.getByText(/^People with power level 20 or more can change this room's packs\./),
        ).toBeInTheDocument();
    });

    it("says who may change the packs under the name another client set alone, as they may", () => {
        renderTab(roomAt(0, { [ImagePackEventType.Unstable]: 0 }));

        expect(screen.getByRole("button", { name: "Create a pack for this room" })).toBeInTheDocument();
        expect(
            screen.getByText(/^People with power level 0 or more can change this room's packs\./),
        ).toBeInTheDocument();
    });
});
