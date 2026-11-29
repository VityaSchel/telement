/*
Copyright 2024 New Vector Ltd.
Copyright 2023 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, it, expect, beforeEach, vi, type MockedFunction } from "vitest";
import { fireEvent, render, type RenderResult, screen, within } from "test-utils-rtl";
import { type MatrixClient, type Room, EventType, MatrixEvent } from "matrix-js-sdk/src/matrix";
import { mkEvent, mkStubRoom, stubClient } from "test-utils";
import userEvent from "@testing-library/user-event";
import { copyPlainTextToClipboard } from "@element-hq/element-web-shared-utils";

import AdvancedRoomSettingsTab from "./AdvancedRoomSettingsTab";
import dis from "../../../../../dispatcher/dispatcher";
import { Action } from "../../../../../dispatcher/actions";
import { MatrixClientPeg } from "../../../../../MatrixClientPeg";
import Modal from "../../../../../Modal";
import RoomUpgradeDialog from "../../../dialogs/RoomUpgradeDialog";

vi.mock("../../../../../dispatcher/dispatcher");
vi.mock("@element-hq/element-web-shared-utils", async () => ({
    ...(await vi.importActual("@element-hq/element-web-shared-utils")),
    copyPlainTextToClipboard: vi.fn().mockResolvedValue(true),
}));

describe("AdvancedRoomSettingsTab", () => {
    const roomId = "!room:example.com";
    let cli: MatrixClient;
    let room: Room;

    const renderTab = (): RenderResult => {
        return render(<AdvancedRoomSettingsTab room={room} closeSettingsFn={vi.fn()} />);
    };

    beforeEach(() => {
        stubClient();
        cli = MatrixClientPeg.safeGet();
        room = mkStubRoom(roomId, "test room", cli);
        vi.mocked(cli.getRoom).mockReturnValue(room);
        vi.mocked(dis.dispatch).mockReset();
        vi.mocked(room.findPredecessor).mockReturnValue({ roomId: "old_room_id", eventId: "tombstone_event_id" });
    });

    it("should render as expected", () => {
        const tab = renderTab();
        expect(tab.asFragment()).toMatchSnapshot();
    });

    it("should display room ID", () => {
        const tab = renderTab();
        expect(tab.getByText(roomId)).toBeVisible();
    });

    it("should display room version", () => {
        vi.mocked(room.getVersion).mockReturnValue("custom_room_version_1");

        const tab = renderTab();
        expect(tab.getByText("custom_room_version_1")).toBeVisible();
    });

    /** The text of each row of the room information card, its label and what it ends with. */
    const rowsOf = (card: Element): string[][] =>
        [...card.querySelector("[data-settings-row]")!.children].map((row) =>
            [...row.children].map((part) => part.textContent!),
        );

    it("lists the room's ID and version as value rows on one card, without a field", () => {
        vi.mocked(room.getVersion).mockReturnValue("12");
        const tab = renderTab();

        expect(tab.container.querySelectorAll(".mx_SettingsSubsection")).toHaveLength(1);
        const card = tab.container.querySelector<HTMLElement>(".mx_SettingsSubsection_content")!;
        expect(rowsOf(card)).toEqual([
            ["Internal room ID", roomId],
            ["Room version", "12"],
        ]);
        expect(within(card).getByText(roomId)).toHaveClass("mx_SettingsInfoRow_value");
        expect(within(card).getByText("12")).toHaveClass("mx_SettingsInfoRow_value");
        expect(screen.queryByRole("textbox")).toBeNull();
        expect(screen.queryByText("Room version:")).toBeNull();
    });

    it("copies the room's ID from its row", async () => {
        renderTab();

        await userEvent.click(screen.getByRole("button", { name: "Copy" }));
        expect(copyPlainTextToClipboard).toHaveBeenCalledWith(roomId);
    });

    it("offers the upgrade as an accent row after the version, its warning as help under the card", async () => {
        vi.mocked(room.getRecommendedVersion).mockResolvedValue({ version: "12", needsUpgrade: true, urgent: false });
        const createDialog = vi
            .spyOn(Modal, "createDialog")
            .mockReturnValue({} as ReturnType<typeof Modal.createDialog>);
        const tab = renderTab();

        const upgrade = await screen.findByRole("button", {
            name: "Upgrade this room to the recommended room version",
        });
        const card = tab.container.querySelector(".mx_SettingsSubsection_content")!;
        expect(card.querySelector("[data-settings-row]")!.lastElementChild).toBe(upgrade);
        expect(upgrade).toHaveAttribute("data-settings-row");
        const help = tab.container.querySelector<HTMLElement>(".mx_SettingsSubsection_description")!;
        expect(
            within(help)
                .getByText(/upgrading a room will/)
                .closest("p"),
        ).toHaveClass("mx_SettingsTab_warningText");
        await userEvent.click(upgrade);
        expect(createDialog).toHaveBeenCalledWith(RoomUpgradeDialog, { room });
    });

    it("displays message when room cannot federate", () => {
        const createEvent = new MatrixEvent({
            sender: "@a:b.com",
            type: EventType.RoomCreate,
            content: { "m.federate": false },
            room_id: room.roomId,
            state_key: "",
        });
        vi.spyOn(room.currentState, "getStateEvents").mockImplementation((type) =>
            type === EventType.RoomCreate ? createEvent : null,
        );

        const tab = renderTab();
        expect(screen.getByText("This room is not accessible by remote Matrix servers")).toBeInTheDocument();
        // Under the card, as help about it
        expect(tab.container.querySelector(".mx_SettingsSubsection_description")).toHaveTextContent(
            "This room is not accessible by remote Matrix servers",
        );
    });

    function mockStateEvents(room: Room): void {
        const createEvent = mkEvent({
            event: true,
            user: "@a:b.com",
            type: EventType.RoomCreate,
            content: { predecessor: { room_id: "old_room_id", event_id: "tombstone_event_id" } },
            room: room.roomId,
        });

        // Because we're mocking Room.findPredecessor, it may not be necessary
        // to provide the actual event here, but we do need the create event,
        // and in future this may be needed, so included for symmetry.
        const predecessorEvent = mkEvent({
            event: true,
            user: "@a:b.com",
            type: EventType.RoomPredecessor,
            content: { predecessor_room_id: "old_room_id_via_predecessor" },
            room: room.roomId,
        });

        type GetStateEvents2Args = (eventType: EventType | string, stateKey: string) => MatrixEvent | null;

        const getStateEvents = vi.spyOn(
            room.currentState,
            "getStateEvents",
        ) as unknown as MockedFunction<GetStateEvents2Args>;

        getStateEvents.mockImplementation((eventType: string | null, _key: string) => {
            switch (eventType) {
                case EventType.RoomCreate:
                    return createEvent;
                case EventType.RoomPredecessor:
                    return predecessorEvent;
                default:
                    return null;
            }
        });
    }

    it("should link to predecessor room", async () => {
        mockStateEvents(room);
        const tab = renderTab();
        const link = await tab.findByRole("button", { name: "View older messages in test room." });
        // An accent row on the card, after the version
        expect(rowsOf(tab.container.querySelector(".mx_SettingsSubsection_content")!)[2]).toEqual([
            "View older messages in test room.",
        ]);
        fireEvent.click(link);
        expect(dis.dispatch).toHaveBeenCalledWith({
            action: Action.ViewRoom,
            event_id: "tombstone_event_id",
            room_id: "old_room_id",
        });
    });

    it("handles when room is a space", async () => {
        mockStateEvents(room);
        vi.spyOn(room, "isSpaceRoom").mockReturnValue(true);

        mockStateEvents(room);
        const tab = renderTab();
        const link = await tab.findByText("View older version of test room.");
        expect(link).toBeInTheDocument();
        expect(screen.getByText("Space information")).toBeInTheDocument();
    });
});
