/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Room } from "matrix-js-sdk/src/matrix";
import { stubClient } from "test-utils";
import { render, screen, waitFor } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";

import dis from "../../dispatcher/dispatcher";
import { Action } from "../../dispatcher/actions";
import { TimelineRenderingType } from "../../contexts/RoomContext";
import SettingsStore from "../../settings/SettingsStore";
import { SettingLevel } from "../../settings/SettingLevel";
import RightPanelStore from "../../stores/right-panel/RightPanelStore";
import { ComposerDrawerTab, ComposerDrawerViewModel } from "../../viewmodels/telement/composer/ComposerDrawerViewModel";
import { ComposerDrawerCard } from "./ComposerDrawerCard";
import type { StickersTabProps } from "./StickersTab";

vi.mock("../../emojipicker/EmojiPickerWithRecents", () => ({
    EmojiPickerWithRecents: ({
        onChoose,
        onFinished,
    }: {
        onChoose: (unicode: string) => boolean;
        onFinished: () => void;
    }) => (
        <button
            onClick={() => {
                onChoose("😀");
                onFinished();
            }}
        >
            Choose 😀
        </button>
    ),
}));
vi.mock("./StickersTab", () => ({
    StickersTab: ({ room, relation, replyToEvent, onFinished }: StickersTabProps) => (
        <button onClick={onFinished}>
            Stickers for {room.roomId} in {relation?.event_id ?? "the room"}, replying to{" "}
            {replyToEvent?.getId() ?? "what its composer replies to"}
        </button>
    ),
}));

describe("ComposerDrawerCard", () => {
    const room = new Room("!room:example.org", stubClient(), "@me:example.org");

    beforeEach(async () => {
        await SettingsStore.setValue("ComposerDrawer.docked", null, SettingLevel.DEVICE, true);
    });

    afterEach(() => {
        new ComposerDrawerViewModel().onTabSelected(ComposerDrawerTab.Emoji);
        vi.restoreAllMocks();
        SettingsStore.reset();
    });

    it("is a pane titled after its open tab, the drawer filling it with its tabs at the bottom", async () => {
        render(<ComposerDrawerCard room={room} />);

        expect(screen.getByRole("heading", { name: "Emoji" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Keep on the side" })).toBeNull();
        const drawer = screen.getByRole("tabpanel").parentElement!;
        expect(drawer).toHaveClass("mx_TelementComposerDrawer", "mx_TelementComposerDrawer_docked");
        expect(drawer.closest(".mx_BaseCard")).toHaveClass("mx_TelementComposerDrawerCard");

        await userEvent.click(screen.getByRole("tab", { name: "Stickers" }));

        expect(screen.getByRole("heading", { name: "Stickers" })).toBeInTheDocument();
    });

    it("puts emoji in the room's composer and stays open", async () => {
        const dispatch = vi.spyOn(dis, "dispatch");
        const hide = vi.spyOn(RightPanelStore.instance, "hide");
        render(<ComposerDrawerCard room={room} />);

        await userEvent.click(screen.getByRole("button", { name: "Choose 😀" }));

        expect(dispatch).toHaveBeenCalledWith({
            action: Action.ComposerInsert,
            text: "😀",
            timelineRenderingType: TimelineRenderingType.Room,
        });
        expect(hide).not.toHaveBeenCalled();
        expect(screen.getByRole("tabpanel")).toBeInTheDocument();
    });

    it("sends stickers to the room, replying to what its composer replies to when they're sent, and stays open", async () => {
        const hide = vi.spyOn(RightPanelStore.instance, "hide");
        render(<ComposerDrawerCard room={room} />);
        await userEvent.click(screen.getByRole("tab", { name: "Stickers" }));

        await userEvent.click(
            screen.getByRole("button", {
                name: "Stickers for !room:example.org in the room, replying to what its composer replies to",
            }),
        );

        expect(hide).not.toHaveBeenCalled();
    });

    it("shows the drawer above the composer again from its header", async () => {
        vi.spyOn(RightPanelStore.instance, "isComposerDrawerOpen").mockReturnValue(true);
        const hide = vi.spyOn(RightPanelStore.instance, "hide").mockImplementation(() => {});
        render(<ComposerDrawerCard room={room} />);

        await userEvent.click(screen.getByRole("button", { name: "Show above the composer" }));

        expect(hide).toHaveBeenCalledWith(room.roomId);
        await waitFor(() => expect(SettingsStore.getValue("ComposerDrawer.docked")).toBe(false));
    });
});
