/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Room } from "matrix-js-sdk/src/matrix";
import { getRoomContext, mkEvent, stubClient } from "test-utils";
import { render, screen, waitFor, within } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";

import { ChevronFace } from "../../components/structures/ContextMenu";
import UIStore from "../../stores/UIStore";
import { ComposerDrawerTab, ComposerDrawerViewModel } from "../../viewmodels/telement/composer/ComposerDrawerViewModel";
import { ComposerDrawerButton } from "./ComposerDrawerButton";
import SdkConfig from "../../SdkConfig";
import { ScopedRoomContextProvider } from "../../contexts/ScopedRoomContext";
import { TimelineRenderingType } from "../../contexts/RoomContext";
import SettingsStore from "../../settings/SettingsStore";
import { SettingLevel } from "../../settings/SettingLevel";
import RightPanelStore from "../../stores/right-panel/RightPanelStore";
import { RightPanelPhases } from "../../stores/right-panel/RightPanelStorePhases";
import { UPDATE_EVENT } from "../../stores/AsyncStore";
import type { StickersTabProps } from "./StickersTab";
import type { GifsTabProps } from "./GifsTab";

// The real picker lays out its grid with measured sizes, which happy-dom doesn't provide. Like the real one, the stand-in
// starts with a search field and marks its selected category for the focus lock.
vi.mock("../../emojipicker/EmojiPickerWithRecents", () => ({
    EmojiPickerWithRecents: ({ onChoose }: { onChoose: (unicode: string) => boolean }) => (
        <>
            <input aria-label="Search" />
            <button role="tab" aria-selected tabIndex={0} data-autofocus>
                Smileys & People
            </button>
            <button onClick={() => onChoose("😀")}>Choose 😀</button>
        </>
    ),
}));

// The Stickers tab has its own tests; this one stands in for it with what the drawer gives it
vi.mock("./StickersTab", () => ({
    StickersTab: ({ room, replyToEvent, onFinished }: StickersTabProps) => (
        <button onClick={onFinished}>
            Stickers for {room.roomId}, replying to {replyToEvent?.getId()}
        </button>
    ),
}));

// The GIFs tab has its own tests too
vi.mock("./GifsTab", () => ({
    GifsTab: ({ room, relation, replyToEvent, apiKey, onFinished }: GifsTabProps) => (
        <button onClick={onFinished}>
            GIFs for {room.roomId} in {relation?.event_id ?? "the room"}, replying to {replyToEvent?.getId()}, with{" "}
            {apiKey}
        </button>
    ),
}));

describe("ComposerDrawerButton", () => {
    const room = new Room("!room:example.org", stubClient(), "@me:example.org");
    const replyToEvent = mkEvent({
        event: true,
        type: "m.room.message",
        content: {},
        user: "@a:example.org",
        room: room.roomId,
        id: "$reply",
    });

    const renderButton = () => {
        const props = { addEmoji: vi.fn(() => true), room, replyToEvent };
        render(
            <ScopedRoomContextProvider {...getRoomContext(room, { timelineRenderingType: TimelineRenderingType.Room })}>
                <ComposerDrawerButton {...props} />
            </ScopedRoomContextProvider>,
        );
        return props;
    };

    afterEach(() => {
        // The drawer reopens on the tab used last; every test starts on Emoji
        new ComposerDrawerViewModel().onTabSelected(ComposerDrawerTab.Emoji);
        SdkConfig.reset();
    });

    it("opens the emoji picker and inserts the chosen emoji", async () => {
        const { addEmoji } = renderButton();

        await userEvent.click(screen.getByRole("button", { name: "Emoji" }));
        expect(screen.getByRole("tab", { name: "Emoji" })).toHaveAttribute("aria-selected", "true");
        // The menu's corners are rounded to match the drawer's
        expect(screen.getByRole("tablist").closest(".mx_ContextualMenu")).toHaveClass("mx_TelementComposerDrawer_menu");
        await userEvent.click(screen.getByRole("button", { name: "Choose 😀" }));

        expect(addEmoji).toHaveBeenCalledWith("😀");
    });

    it("tells assistive technologies that it opens the drawer, and whether it is open", async () => {
        renderButton();
        const button = screen.getByRole("button", { name: "Emoji" });
        expect(button).toHaveAttribute("aria-haspopup", "true");
        expect(button).toHaveAttribute("aria-expanded", "false");

        await userEvent.click(button);
        expect(button).toHaveAttribute("aria-expanded", "true");

        await userEvent.keyboard("[Escape]");
        await waitFor(() => expect(screen.queryByRole("tablist")).toBeNull());
        expect(button).toHaveAttribute("aria-expanded", "false");
    });

    it("focuses the element the emoji picker marks, before its own selected tab", async () => {
        renderButton();

        await userEvent.click(screen.getByRole("button", { name: "Emoji" }));

        await waitFor(() => expect(screen.getByRole("tab", { name: "Smileys & People" })).toHaveFocus());
        expect(screen.getByRole("textbox", { name: "Search" })).not.toHaveFocus();
    });

    it("leaves the focus in a menu opened from the drawer, which keeps it itself, and elsewhere brings it back", async () => {
        renderButton();
        await userEvent.click(screen.getByRole("button", { name: "Emoji" }));
        await waitFor(() => expect(screen.getByRole("tab", { name: "Smileys & People" })).toHaveFocus());
        // Where Compound puts a menu, such as a sticker's or a GIF's: outside the drawer, under the page's body
        const menu = document.createElement("div");
        menu.setAttribute("data-radix-menu-content", "");
        const item = document.createElement("button");
        menu.append(item);
        const outside = document.createElement("button");
        document.body.append(menu, outside);

        item.focus();
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(item).toHaveFocus();

        outside.focus();
        await waitFor(() => expect(screen.getByRole("tab", { name: "Smileys & People" })).toHaveFocus());
        menu.remove();
        outside.remove();
    });

    it("gives focus back to the button on close", async () => {
        renderButton();
        const button = screen.getByRole("button", { name: "Emoji" });

        await userEvent.click(button);
        await userEvent.keyboard("[Escape]");
        await waitFor(() => expect(screen.queryByRole("tablist")).toBeNull());

        expect(button).toHaveFocus();
    });

    it("opens where the composer's menus do, its end on the button's end, and stays there while emoji are picked", async () => {
        const props = { addEmoji: vi.fn(() => true), room };
        // MessageComposer's spot for its menus: over the composer, ending on the composer's end
        const menuPosition = { bottom: 120, right: 0, chevronFace: ChevronFace.None };
        const { rerender } = render(<ComposerDrawerButton {...props} menuPosition={menuPosition} />);
        const button = screen.getByRole("button", { name: "Emoji" });
        const buttonRect = vi.spyOn(button, "getBoundingClientRect");
        buttonRect.mockReturnValue(new DOMRect(UIStore.instance.windowWidth - 44, 700, 36, 36));

        await userEvent.click(button);
        const wrapper = screen.getByRole("tablist").closest<HTMLElement>(".mx_ContextualMenu_wrapper")!;
        expect(wrapper.style).toMatchObject({ bottom: "120px", right: "8px" });

        // Picking an emoji brings in the send button, which moves the emoji button towards the start
        buttonRect.mockReturnValue(new DOMRect(UIStore.instance.windowWidth - 86, 700, 36, 36));
        await userEvent.click(screen.getByRole("button", { name: "Choose 😀" }));
        rerender(<ComposerDrawerButton {...props} menuPosition={{ ...menuPosition }} />);

        expect(wrapper.style).toMatchObject({ bottom: "120px", right: "8px" });
    });

    it("has Emoji and Stickers tabs, the Stickers tab sending where the composer would and closing the drawer", async () => {
        renderButton();
        await userEvent.click(screen.getByRole("button", { name: "Emoji" }));

        const tabs = within(screen.getByRole("tablist")).getAllByRole("tab");
        expect(tabs.map((tab) => tab.textContent)).toEqual(["Emoji", "Stickers"]);
        await userEvent.click(screen.getByRole("tab", { name: "Stickers" }));
        await userEvent.click(
            screen.getByRole("button", { name: "Stickers for !room:example.org, replying to $reply" }),
        );

        await waitFor(() => expect(screen.queryByRole("tablist")).toBeNull());
    });

    it("reopens on the tab used last", async () => {
        renderButton();
        const button = screen.getByRole("button", { name: "Emoji" });
        await userEvent.click(button);
        await userEvent.click(screen.getByRole("tab", { name: "Stickers" }));
        await userEvent.keyboard("[Escape]");
        await waitFor(() => expect(screen.queryByRole("tablist")).toBeNull());

        await userEvent.click(button);

        expect(screen.getByRole("tab", { name: "Stickers" })).toHaveAttribute("aria-selected", "true");
    });

    it("has a GIFs tab after Stickers with a GIPHY key, sending in the composer's thread and closing the drawer", async () => {
        SdkConfig.put({ giphy: { api_key: "test-key" } });
        const relation = { rel_type: "m.thread", event_id: "$thread" };
        render(
            <ComposerDrawerButton
                addEmoji={vi.fn(() => true)}
                room={room}
                relation={relation}
                replyToEvent={replyToEvent}
            />,
        );
        await userEvent.click(screen.getByRole("button", { name: "Emoji" }));

        const tabs = within(screen.getByRole("tablist")).getAllByRole("tab");
        expect(tabs.map((tab) => tab.textContent)).toEqual(["Emoji", "Stickers", "GIFs"]);
        await userEvent.click(screen.getByRole("tab", { name: "GIFs" }));
        await userEvent.click(
            screen.getByRole("button", {
                name: "GIFs for !room:example.org in $thread, replying to $reply, with test-key",
            }),
        );

        await waitFor(() => expect(screen.queryByRole("tablist")).toBeNull());
    });

    describe("docked in the side pane", () => {
        let paneOpen = false;

        beforeEach(() => {
            paneOpen = false;
            vi.spyOn(RightPanelStore.instance, "isComposerDrawerOpen").mockImplementation(() => paneOpen);
            vi.spyOn(RightPanelStore.instance, "setCard").mockImplementation(() => {
                paneOpen = true;
                RightPanelStore.instance.emit(UPDATE_EVENT);
            });
            vi.spyOn(RightPanelStore.instance, "hide").mockImplementation(() => {
                paneOpen = false;
                RightPanelStore.instance.emit(UPDATE_EVENT);
            });
        });

        afterEach(() => {
            vi.restoreAllMocks();
            SettingsStore.reset();
        });

        it("offers to dock the room composer's drawer, which then opens in the side pane", async () => {
            renderButton();
            await userEvent.click(screen.getByRole("button", { name: "Emoji" }));

            await userEvent.click(screen.getByRole("button", { name: "Keep on the side" }));

            await waitFor(() => expect(screen.queryByRole("tablist")).toBeNull());
            expect(SettingsStore.getValue("ComposerDrawer.docked")).toBe(true);
            await waitFor(() =>
                expect(RightPanelStore.instance.setCard).toHaveBeenCalledWith(
                    { phase: RightPanelPhases.ComposerDrawer },
                    true,
                    room.roomId,
                ),
            );
        });

        it("opens and closes the docked drawer in the side pane, saying so", async () => {
            await SettingsStore.setValue("ComposerDrawer.docked", null, SettingLevel.DEVICE, true);
            renderButton();
            const button = screen.getByRole("button", { name: "Emoji" });
            expect(button).toHaveAttribute("aria-controls", "mx_RightPanel");
            expect(button).not.toHaveAttribute("aria-haspopup");
            expect(button).toHaveAttribute("aria-expanded", "false");

            await userEvent.click(button);
            expect(screen.queryByRole("tablist")).toBeNull();
            expect(button).toHaveAttribute("aria-expanded", "true");
            expect(button).toHaveClass("mx_EmojiButton_highlight");

            await userEvent.click(button);
            expect(RightPanelStore.instance.hide).toHaveBeenCalledWith(room.roomId);
            expect(button).toHaveAttribute("aria-expanded", "false");
        });

        it("keeps a thread's drawer above its composer, without a dock button, as the thread fills the side pane", async () => {
            await SettingsStore.setValue("ComposerDrawer.docked", null, SettingLevel.DEVICE, true);
            render(
                <ComposerDrawerButton
                    addEmoji={vi.fn(() => true)}
                    room={room}
                    relation={{ rel_type: "m.thread", event_id: "$thread" }}
                />,
            );

            await userEvent.click(screen.getByRole("button", { name: "Emoji" }));

            expect(screen.getByRole("tablist")).toBeInTheDocument();
            expect(screen.queryByRole("button", { name: "Keep on the side" })).toBeNull();
            expect(RightPanelStore.instance.setCard).not.toHaveBeenCalled();
        });
    });
});
