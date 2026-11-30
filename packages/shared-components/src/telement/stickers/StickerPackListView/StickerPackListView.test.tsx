/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { composeStories } from "@storybook/react-vite";
import userEvent from "@testing-library/user-event";
import { act, render, screen } from "@test-utils";
import { describe, expect, it, vi } from "vitest";
// The layout assertions need the real spacing tokens and Telement's tokens
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "@vector-im/compound-web/dist/style.css";
import "../../tokens.css";

import * as stories from "./StickerPackListView.stories";
import {
    StickerPackListView,
    type StickerPackListItem,
    type StickerPackListViewActions,
    type StickerPackListViewModel,
    type StickerPackListViewSnapshot,
} from "./StickerPackListView";
import { SettingsStoryCard } from "../../settings/SettingsStoryCard";

const { Default, UnavailableAndLegacy, RoomPacksReadOnly } = composeStories(stories);

class TestListViewModel implements StickerPackListViewModel {
    public readonly createPack = vi.fn();
    public readonly openPack = vi.fn<StickerPackListViewActions["openPack"]>();
    public readonly runAction = vi.fn<StickerPackListViewActions["runAction"]>();
    public readonly movePack = vi.fn<StickerPackListViewActions["movePack"]>();
    private readonly listeners = new Set<() => void>();

    public constructor(private snapshot: StickerPackListViewSnapshot) {}

    public getSnapshot = (): StickerPackListViewSnapshot => this.snapshot;

    public subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    public update(changes: Partial<StickerPackListViewSnapshot>): void {
        this.snapshot = { ...this.snapshot, ...changes };
        act(() => this.listeners.forEach((listener) => listener()));
    }
}

const PACKS: StickerPackListItem[] = ["Daily moods", "Critters", "Reactions"].map((name, index) => ({
    id: `pack-${index}`,
    name,
    description: `${index + 10} stickers`,
    openable: true,
    movable: true,
    action: { kind: "delete", label: "Delete" },
}));

const renderList = (snapshot: Partial<StickerPackListViewSnapshot> = {}) => {
    const vm = new TestListViewModel({ createLabel: "Create a pack", packs: PACKS, ...snapshot });
    const result = render(
        <SettingsStoryCard>
            <StickerPackListView vm={vm} />
        </SettingsStoryCard>,
    );
    return { vm, ...result };
};

/** Where the text of an element is drawn. */
function textBox(element: Element): DOMRect {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getBoundingClientRect();
}

/** A pack's row by its name. */
const row = (name: string): HTMLElement => screen.getByText(name).closest("li")!;

/** Dispatches a drag event as the browser does, with a real DataTransfer that keeps what the drag set. */
function drag(type: string, target: Element, transfer: DataTransfer, init: MouseEventInit = {}): void {
    act(() => {
        target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer, ...init }));
    });
}

describe("StickerPackListView", () => {
    it("starts with Create a pack in the accent, then 52px rows with a 36px icon on the card's edge", () => {
        render(<Default />);
        const card = screen.getByTestId("card").getBoundingClientRect();

        const create = screen.getByRole("button", { name: "Create a pack" });
        expect(create.getBoundingClientRect().height).toBe(44);
        expect(create.getBoundingClientRect().top - card.top).toBe(4);

        const moods = row("Daily moods");
        const box = moods.getBoundingClientRect();
        expect(box.height).toBe(52);
        expect([box.left - card.left, card.right - box.right]).toEqual([4, 4]);
        expect(box.top).toBe(create.getBoundingClientRect().bottom);
        const icon = moods.querySelector("img")!.getBoundingClientRect();
        expect([icon.width, icon.height, icon.left - card.left]).toEqual([36, 36, 16]);
        expect(textBox(screen.getByText("Daily moods")).left - icon.right).toBe(12);
        expect(screen.getByText("24 stickers")).toBeVisible();
        expect(card.bottom - row("Party time").getBoundingClientRect().bottom).toBe(4);
    });

    it("ends each row with its action, its label on the card's edge, Delete in red and Remove in the accent", () => {
        render(<Default />);
        const card = screen.getByTestId("card").getBoundingClientRect();

        const remove = screen.getByRole("button", { name: "Remove Party time" });
        const del = screen.getByRole("button", { name: "Delete Daily moods" });
        expect(Math.round(card.right - textBox(remove).right)).toBe(16);
        expect(getComputedStyle(del).color).not.toBe(getComputedStyle(remove).color);
        expect(getComputedStyle(remove).color).toBe(getComputedStyle(screen.getByText("Create a pack")).color);
    });

    it("creates, opens and acts on packs", async () => {
        const { vm } = renderList();

        await userEvent.click(screen.getByRole("button", { name: "Create a pack" }));
        expect(vm.createPack).toHaveBeenCalled();
        await userEvent.click(screen.getByRole("button", { name: /^Critters/ }));
        expect(vm.openPack).toHaveBeenCalledWith("pack-1");
        await userEvent.click(screen.getByRole("button", { name: "Delete Reactions" }));
        expect(vm.runAction).toHaveBeenCalledWith("pack-2");

        vm.update({ busyId: "pack-2" });
        expect(screen.getByRole("button", { name: "Delete Reactions" })).toBeDisabled();
    });

    it("has no Create a pack without its label, and doesn't open what can't be read", () => {
        render(<UnavailableAndLegacy />);
        expect(screen.queryByRole("button", { name: /^Unavailable pack/ })).toBeNull();
        expect(screen.getByText("This pack is in a room you're not in.")).toBeVisible();
        expect(screen.getByRole("button", { name: "Move to Telement's packs From other apps" })).toBeVisible();

        render(<RoomPacksReadOnly />);
        expect(screen.getAllByRole("button", { name: "Create a pack" })).toHaveLength(1);
        expect(screen.getByRole("button", { name: "Add to my stickers Trail days" })).toBeVisible();
    });

    it("says so when there is nothing to list and nothing to create, in a row's place", () => {
        const { vm } = renderList({ createLabel: undefined, packs: [], emptyText: "This room has no sticker packs." });

        const empty = screen.getByText("This room has no sticker packs.");
        expect(empty.getBoundingClientRect().height).toBe(44);
        expect(screen.queryByRole("list")).toBeNull();
        vm.update({ createLabel: "Create a pack for this room" });
        expect(screen.queryByText("This room has no sticker packs.")).toBeNull();
    });

    it("moves a pack dropped on another, before or after it by the half it lands on", () => {
        const { vm } = renderList();
        const transfer = new DataTransfer();
        const target = row("Reactions");
        const box = target.getBoundingClientRect();

        drag("dragstart", row("Daily moods"), transfer);
        drag("dragover", target, transfer, { clientX: box.left + 8, clientY: box.bottom - 4 });
        expect(target).toHaveAttribute("data-drop-position", "after");
        drag("drop", target, transfer, { clientX: box.left + 8, clientY: box.bottom - 4 });

        expect(vm.movePack).toHaveBeenCalledWith("pack-0", 2);
    });

    it("moves the focused pack with Alt and the up and down arrow keys, and only packs that can move", async () => {
        const { vm } = renderList({ packs: [...PACKS, { ...PACKS[0], id: "legacy", name: "Old", movable: false }] });

        screen.getByRole("button", { name: /^Critters/ }).focus();
        await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
        expect(vm.movePack).toHaveBeenLastCalledWith("pack-1", 0);
        await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
        expect(vm.movePack).toHaveBeenLastCalledWith("pack-1", 2);

        expect(row("Old")).not.toHaveAttribute("draggable");
        screen.getByRole("button", { name: /^Old/ }).focus();
        await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
        expect(vm.movePack).toHaveBeenCalledTimes(2);
    });
});
