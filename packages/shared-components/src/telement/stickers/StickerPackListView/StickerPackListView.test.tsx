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
import { page } from "vitest/browser";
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
    public readonly importZip = vi.fn<NonNullable<StickerPackListViewActions["importZip"]>>();
    public readonly importFromAccount = vi.fn<NonNullable<StickerPackListViewActions["importFromAccount"]>>();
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

/** Where the text of a node is drawn. */
function textBox(node: Node): DOMRect {
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect();
}

/** A pack's row by its name. */
const row = (name: string): HTMLElement => screen.getByText(name).closest("li")!;

const ZIP_ROW = "Import a zip from @StickerZipBot";
const ACCOUNT_ROW = "Import from your Telegram account";

/** The bot's row. */
const importRow = (): HTMLElement =>
    screen.getByRole("button", { name: ZIP_ROW }).closest<HTMLElement>("[data-settings-row]")!;

/** The Import from your Telegram account row. */
const accountRow = (): HTMLElement =>
    screen.getByRole("button", { name: ACCOUNT_ROW }).closest<HTMLElement>("[data-settings-row]")!;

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
        expect(box.top).toBe(importRow().getBoundingClientRect().bottom);
        const icon = moods.querySelector("img")!.getBoundingClientRect();
        expect([icon.width, icon.height, icon.left - card.left]).toEqual([36, 36, 16]);
        expect(textBox(screen.getByText("Daily moods")).left - icon.right).toBe(12);
        expect(screen.getByText("24 stickers")).toBeVisible();
        expect(card.bottom - row("Party time").getBoundingClientRect().bottom).toBe(4);
    });

    it("puts the account's row under Create a pack, in its style, saying it signs in, and opens the dialog", async () => {
        const { vm } = renderList({ importBot: "StickerZipBot", accountImport: true });
        const create = screen.getByRole("button", { name: "Create a pack" });
        const button = screen.getByRole("button", { name: ACCOUNT_ROW });
        const box = accountRow().getBoundingClientRect();

        expect(box.top).toBe(create.getBoundingClientRect().bottom);
        expect(importRow().getBoundingClientRect().top).toBe(box.bottom);
        expect(textBox(button).left).toBe(textBox(screen.getByText("Create a pack")).left);
        expect(getComputedStyle(button).color).toBe(getComputedStyle(screen.getByText("Create a pack")).color);
        expect(button).toHaveAccessibleDescription("Sign in to import your sticker sets and saved GIFs.");

        await userEvent.click(button);
        expect(vm.importFromAccount).toHaveBeenCalledTimes(1);
    });

    it("has no account's row outside the desktop app that can sign in to Telegram", () => {
        renderList({ importBot: "StickerZipBot", accountImport: false });
        expect(screen.queryByRole("button", { name: ACCOUNT_ROW })).toBeNull();
        expect(screen.getByRole("button", { name: ZIP_ROW })).toBeVisible();
    });

    it("puts the bot's row under the account's, in Create a pack's style, over a line whose bot name links to the bot", () => {
        render(<Default />);
        const card = screen.getByTestId("card").getBoundingClientRect();
        const create = screen.getByRole("button", { name: "Create a pack" });
        const button = screen.getByRole("button", { name: ZIP_ROW });
        const box = importRow().getBoundingClientRect();

        expect(box.top).toBe(accountRow().getBoundingClientRect().bottom);
        expect([box.left - card.left, card.right - box.right]).toEqual([4, 4]);
        // The icon and the label where Create a pack has its own, the icon centered on the two lines
        const createIcon = create.querySelector("svg")!.getBoundingClientRect();
        const icon = importRow().querySelector("svg")!.getBoundingClientRect();
        expect([icon.width, icon.left]).toEqual([createIcon.width, createIcon.left]);
        expect(icon.top + icon.height / 2).toBe(box.top + box.height / 2);
        expect(textBox(button).left).toBe(textBox(screen.getByText("Create a pack")).left);
        const label = getComputedStyle(button);
        const createLabel = getComputedStyle(screen.getByText("Create a pack"));
        expect([label.color, label.fontWeight, label.fontSize]).toEqual([
            createLabel.color,
            createLabel.fontWeight,
            createLabel.fontSize,
        ]);

        // The line wraps on a narrow card rather than being cut, the row growing past its 52px with 4px under it
        const description = document.getElementById(button.getAttribute("aria-describedby")!)!;
        const lines = description.getBoundingClientRect();
        expect(lines.right).toBeLessThanOrEqual(card.right - 16);
        expect(box.bottom - lines.bottom).toBe(4);
        expect(box.height).toBeGreaterThan(52);
        // The external icon's word joiner aside
        expect(description).toHaveTextContent(
            "Send a sticker to @StickerZipBot\u2060 in Telegram, then import the zip it sends you.",
        );
        expect(button).toHaveAccessibleDescription(
            "Send a sticker to @StickerZipBot in Telegram, then import the zip it sends you.",
        );
        expect(getComputedStyle(description).fontSize).toBe("13px");
        expect(getComputedStyle(description).color).not.toBe(createLabel.color);

        // The bot's name leaves the app: in the accent, underlined in the line's weight and size, with the external icon
        const link = screen.getByRole("link", { name: "@StickerZipBot" });
        expect(link).toHaveAttribute("href", "https://t.me/StickerZipBot");
        expect(link).toHaveAttribute("target", "_blank");
        const linkStyle = getComputedStyle(link);
        const lineStyle = getComputedStyle(description);
        expect([linkStyle.color, linkStyle.textDecorationLine]).toEqual([createLabel.color, "underline"]);
        expect([linkStyle.fontWeight, linkStyle.fontSize]).toEqual([lineStyle.fontWeight, lineStyle.fontSize]);
        const externalIcon = link.querySelector("svg")!;
        expect(externalIcon.closest("[aria-hidden]")).not.toBeNull();
        expect(externalIcon.getBoundingClientRect().left).toBeGreaterThan(textBox(link.firstChild!).right);
    });

    it("picks a zip from anywhere on the bot's row but the bot's link, and imports it", async () => {
        await page.viewport(1024, 768);
        const { vm } = renderList({ importBot: "StickerZipBot" });
        const input = importRow().querySelector<HTMLInputElement>("input[type=file]")!;
        const click = vi.spyOn(input, "click").mockImplementation(() => {});
        expect(input).toHaveAttribute("accept", ".zip,application/zip");

        // The row's end, past the text, and the link's middle
        const box = importRow().getBoundingClientRect();
        const end = document.elementFromPoint(box.right - 8, box.top + box.height / 2);
        const link = screen.getByRole("link", { name: "@StickerZipBot" }).getBoundingClientRect();
        expect(end).toBe(screen.getByRole("button", { name: ZIP_ROW }));
        expect(document.elementFromPoint(link.left + link.width / 2, link.top + link.height / 2)).toBe(
            screen.getByRole("link"),
        );
        await userEvent.click(end!);
        expect(click).toHaveBeenCalledTimes(1);

        const zip = new File(["PK"], "Cats.zip", { type: "application/zip" });
        await userEvent.upload(input, zip);
        expect(vm.importZip).toHaveBeenCalledWith(zip);
        expect(input.value).toBe("");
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
        expect(screen.queryByRole("button", { name: ZIP_ROW })).toBeNull();
        expect(screen.queryByRole("button", { name: ACCOUNT_ROW })).toBeNull();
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
