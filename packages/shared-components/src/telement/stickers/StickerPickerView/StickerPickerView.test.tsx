/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import userEvent from "@testing-library/user-event";
import { act, render, screen, waitFor, within } from "@test-utils";
import { describe, expect, it, vi } from "vitest";
// The layout assertions need the real spacing tokens, Compound's pill radius and Telement's radius tokens
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "../../tokens.css";

import {
    StickerPickerView,
    type StickerPickerSection,
    type StickerPickerViewActions,
    type StickerPickerViewModel,
    type StickerPickerViewSnapshot,
} from "./StickerPickerView";
import { ballVideoSticker, emojiImage, pickerStickers } from "../stickers-mock";
import { TestViewModel } from "../../../test/utils/TestViewModel";
import { installCompoundWebLayer } from "../../../test/utils/compoundWebLayer";

const SECTIONS: StickerPickerSection[] = [
    { id: "favorites", kind: "favorites", title: "Favorites", stickers: pickerStickers(["😍", "👍"], ["😍", "👍"]) },
    { id: "recent", kind: "recent", title: "Recent", stickers: pickerStickers(["🥶", "👍"], ["👍"]) },
    {
        id: "moods",
        kind: "pack",
        title: "Daily moods",
        stickers: pickerStickers(["😀", "😂", "🤣", "😭", "😉", "😍", "🤩"], ["😍"]),
    },
    { id: "critters", kind: "pack", title: "Critters", stickers: pickerStickers(["😺", "🦊"]) },
];

const SNAPSHOT: StickerPickerViewSnapshot = {
    tabs: [
        { id: "favorites", kind: "favorites", label: "Favorites" },
        { id: "recent", kind: "recent", label: "Recent" },
        { id: "moods", kind: "pack", label: "Daily moods", iconSrc: emojiImage("😊") },
        { id: "critters", kind: "pack", label: "Critters", iconSrc: emojiImage("😺"), round: true },
    ],
    sections: SECTIONS,
    query: "",
    showEncryptionNotice: false,
    animation: "loop",
};

class TestStickerPickerViewModel extends TestViewModel<StickerPickerViewSnapshot> implements StickerPickerViewModel {
    public readonly search = vi.fn<StickerPickerViewActions["search"]>((query) => this.update({ query }));
    public readonly send = vi.fn<StickerPickerViewActions["send"]>();
    public readonly toggleFavorite = vi.fn<StickerPickerViewActions["toggleFavorite"]>();
    public readonly removeFromRecent = vi.fn<StickerPickerViewActions["removeFromRecent"]>();
    public readonly clearRecent = vi.fn();
    public readonly viewPack = vi.fn<StickerPickerViewActions["viewPack"]>();
    public readonly dismissEncryptionNotice = vi.fn();
    public readonly createPack = vi.fn();
    public readonly runSectionAction = vi.fn<StickerPickerViewActions["runSectionAction"]>();
}

const renderPicker = (changes: Partial<StickerPickerViewSnapshot> = {}) => {
    const vm = new TestStickerPickerViewModel({ ...SNAPSHOT, ...changes });
    const result = render(
        <div style={{ width: 340 }}>
            <StickerPickerView vm={vm} />
        </div>,
    );
    return { vm, ...result };
};

const sticker = (label: string, index = 0): HTMLElement => screen.getAllByRole("button", { name: label })[index];

describe("StickerPickerView", () => {
    installCompoundWebLayer();

    it("shows each section under its header, in rows of five 60px stickers spread across the search's width", async () => {
        renderPicker();
        await screen.findByRole("heading", { name: "Daily moods" });

        expect(screen.getAllByRole("heading").map((heading) => heading.textContent)).toEqual([
            "Favorites",
            "Recent",
            "Daily moods",
            "Critters",
        ]);
        const moods = screen
            .getAllByRole("row")
            .filter(
                (row) =>
                    row.getAttribute("data-section") === "moods" && within(row).queryAllByRole("gridcell").length > 1,
            );
        expect(moods.map((row) => within(row).getAllByRole("gridcell").length)).toEqual([5, 2]);

        const search = screen.getByRole("textbox", { name: "Search" }).parentElement!.getBoundingClientRect();
        const cells = within(moods[0])
            .getAllByRole("gridcell")
            .map((cell) => cell.getBoundingClientRect());
        expect(cells.map((cell) => [cell.width, cell.height])).toEqual(Array.from({ length: 5 }, () => [64, 64]));
        expect(cells[0].left).toBe(search.left);
        expect(cells[4].right).toBe(search.right);
        const image = moods[0].querySelector("img")!.getBoundingClientRect();
        expect([image.width, image.height]).toEqual([60, 60]);
    });

    it("names each pack in the strip, the room's avatar round, and scrolls to a section when its tab is picked", async () => {
        renderPicker();
        const strip = screen.getByRole("tablist", { name: "Sticker packs" });

        expect(
            within(strip)
                .getAllByRole("tab")
                .map((tab) => tab.getAttribute("aria-label")),
        ).toEqual(["Favorites", "Recent", "Daily moods", "Critters"]);
        expect(
            getComputedStyle(within(strip).getByRole("tab", { name: "Critters" }).querySelector("img")!).borderRadius,
        ).toBe("50%");
        expect(within(strip).getByRole("tab", { name: "Favorites" })).toHaveAttribute("aria-selected", "true");
        // 36px tabs 8px from the top and the start, so the drawer's corners are concentric with them
        const picker = screen.getByRole("region", { name: "Stickers" }).getBoundingClientRect();
        const first = within(strip).getByRole("tab", { name: "Favorites" }).getBoundingClientRect();
        expect([first.width, first.height, first.top - picker.top, first.left - picker.left]).toEqual([36, 36, 8, 8]);

        await userEvent.click(within(strip).getByRole("tab", { name: "Critters" }));

        await waitFor(() =>
            expect(within(strip).getByRole("tab", { name: "Critters" })).toHaveAttribute("aria-selected", "true"),
        );
        expect(screen.getByRole("heading", { name: "Critters" })).toBeVisible();
    });

    it("sends the sticker clicked", async () => {
        const { vm } = renderPicker();

        await userEvent.click(await screen.findByRole("button", { name: "🥶" }));

        expect(vm.send).toHaveBeenCalledWith("recent", "0-🥶");
    });

    it("searches as the user types anywhere, and sends the highlighted result with Enter", async () => {
        const { vm } = renderPicker();
        within(screen.getByRole("tablist")).getByRole("tab", { name: "Favorites" }).focus();

        await userEvent.keyboard("c");

        const search = screen.getByRole("textbox", { name: "Search" });
        expect(search).toHaveFocus();
        expect(vm.search).toHaveBeenLastCalledWith("c");
        vm.update({ sections: [{ id: "results", kind: "results", stickers: pickerStickers(["😺"]) }] });
        await screen.findByRole("button", { name: "😺" });
        expect(screen.queryByRole("heading")).toBeNull();
        await waitFor(() => expect(search).toHaveAttribute("aria-activedescendant", sticker("😺").id));
        await userEvent.keyboard("[Enter]");
        expect(vm.send).toHaveBeenCalledWith("results", "0-😺");
    });

    it("moves through the grid with the arrow keys, from the strip, and sends with Enter", async () => {
        const { vm } = renderPicker();
        await screen.findByRole("button", { name: "🥶" });
        within(screen.getByRole("tablist")).getByRole("tab", { name: "Favorites" }).focus();

        await userEvent.keyboard("[ArrowDown]");
        expect(sticker("😍")).toHaveFocus();
        await userEvent.keyboard("[ArrowRight][ArrowDown]");
        expect(sticker("👍", 1)).toHaveFocus();
        await userEvent.keyboard("[Enter]");

        expect(vm.send).toHaveBeenCalledWith("recent", "1-👍");
    });

    it("names the sticker the arrows mark from the search field to screen readers, and none before", async () => {
        renderPicker();
        await screen.findByRole("button", { name: "🥶" });
        const search = screen.getByRole("textbox", { name: "Search" });

        await userEvent.click(search);
        expect(search).not.toHaveAttribute("aria-activedescendant");

        await userEvent.keyboard("[ArrowDown]");
        expect(search).toHaveFocus();
        expect(search).toHaveAttribute("aria-activedescendant", sticker("😍").id);
        await userEvent.keyboard("[ArrowRight]");
        expect(search).toHaveAttribute("aria-activedescendant", sticker("👍").id);
    });

    it("moves between the strip's tabs with the arrow keys, Home and End", async () => {
        renderPicker();
        const strip = screen.getByRole("tablist");
        within(strip).getByRole("tab", { name: "Favorites" }).focus();

        await userEvent.keyboard("[ArrowRight]");
        expect(within(strip).getByRole("tab", { name: "Recent" })).toHaveFocus();
        await userEvent.keyboard("[End]");
        expect(within(strip).getByRole("tab", { name: "Critters" })).toHaveFocus();
        await userEvent.keyboard("[Home][ArrowLeft]");
        expect(within(strip).getByRole("tab", { name: "Critters" })).toHaveFocus();
    });

    it("offers a sticker's pack, favorite and recent actions on right-click", async () => {
        const { vm } = renderPicker();

        await userEvent.pointer({ keys: "[MouseRight]", target: await screen.findByRole("button", { name: "🥶" }) });
        const menu = await screen.findByRole("menu", { name: "Sticker options" });
        expect(
            within(menu)
                .getAllByRole("menuitem")
                .map((item) => item.textContent),
        ).toEqual(["View pack", "Add to favorites", "Remove from recent"]);
        await userEvent.click(within(menu).getByRole("menuitem", { name: "Remove from recent" }));
        expect(vm.removeFromRecent).toHaveBeenCalledWith("0-🥶");

        await userEvent.pointer({ keys: "[MouseRight]", target: sticker("😍", 1) });
        const packMenu = await screen.findByRole("menu", { name: "Sticker options" });
        expect(
            within(packMenu)
                .getAllByRole("menuitem")
                .map((item) => item.textContent),
        ).toEqual(["View pack", "Remove from favorites"]);
        await userEvent.click(within(packMenu).getByRole("menuitem", { name: "Remove from favorites" }));
        expect(vm.toggleFavorite).toHaveBeenCalledWith("moods", "5-😍");

        await userEvent.pointer({ keys: "[MouseRight]", target: sticker("😂") });
        await userEvent.click(await screen.findByRole("menuitem", { name: "View pack" }));
        expect(vm.viewPack).toHaveBeenCalledWith("moods", "1-😂");
    });

    it("opens no menu on a header", async () => {
        renderPicker();

        await userEvent.pointer({
            keys: "[MouseRight]",
            target: await screen.findByRole("heading", { name: "Recent" }),
        });

        expect(screen.queryByRole("menu")).toBeNull();
    });

    it("plays an animated sticker as it is told: looping, while hovered, or never", async () => {
        const animated = {
            id: "party",
            src: emojiImage("🎉"),
            stillSrc: emojiImage("🎊"),
            label: "🎉",
            favorite: false,
        };
        const { vm } = renderPicker({
            sections: [{ id: "party", kind: "pack", title: "Party", stickers: [animated] }],
        });
        const image = (await screen.findByRole("button", { name: "🎉" })).querySelector("img")!;
        expect(image).toHaveAttribute("src", animated.src);

        vm.update({ animation: "hover" });
        expect(image).toHaveAttribute("src", animated.stillSrc);
        await userEvent.hover(image);
        expect(image).toHaveAttribute("src", animated.src);
        await userEvent.unhover(image);
        expect(image).toHaveAttribute("src", animated.stillSrc);

        vm.update({ animation: "still" });
        await userEvent.hover(image);
        expect(image).toHaveAttribute("src", animated.stillSrc);
    });

    it("plays the sticker the arrow keys move to while looping is off, until the focus leaves it", async () => {
        const ball = { ...ballVideoSticker(), favorite: false };
        renderPicker({
            animation: "hover",
            tabs: [{ id: "balls", kind: "pack", label: "Balls", iconSrc: ball.stillSrc }],
            sections: [{ id: "balls", kind: "pack", title: "Balls", stickers: [ball] }],
        });
        const button = await screen.findByRole("button", { name: "⚽" });
        expect(button.querySelector("img")).toHaveAttribute("src", ball.stillSrc);
        const tab = within(screen.getByRole("tablist")).getByRole("tab", { name: "Balls" });
        tab.focus();

        await userEvent.keyboard("[ArrowDown]");
        expect(button).toHaveFocus();
        expect(button.querySelector("video")).toHaveAttribute("src", ball.src);

        act(() => tab.focus());
        expect(button.querySelector("video")).toBeNull();
        expect(button.querySelector("img")).toHaveAttribute("src", ball.stillSrc);
    });

    it("says stickers aren't end-to-end encrypted when told to, until dismissed", async () => {
        const { vm } = renderPicker({ showEncryptionNotice: true });

        expect(screen.getByRole("note")).toHaveTextContent(
            "Stickers aren't end-to-end encrypted. Your server can see which ones you send.",
        );
        await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
        expect(vm.dismissEncryptionNotice).toHaveBeenCalled();
    });

    it("offers a section's action in its header", async () => {
        const { vm } = renderPicker({
            sections: [
                {
                    id: "legacy",
                    kind: "pack",
                    title: "From other apps",
                    stickers: pickerStickers(["🎉"]),
                    action: "Move to Telement's packs",
                },
            ],
        });

        await userEvent.click(await screen.findByRole("button", { name: "Move to Telement's packs" }));

        expect(vm.runSectionAction).toHaveBeenCalledWith("legacy");
    });

    it("empties the recent stickers from the × at the end of their header, which only Recent has", async () => {
        const { vm } = renderPicker();
        const recent = (await screen.findByRole("heading", { name: "Recent" })).parentElement!;

        const clear = within(recent).getByRole("button", { name: "Clear recent stickers" });
        expect(screen.getAllByRole("button", { name: "Clear recent stickers" })).toHaveLength(1);
        // Its 16px glyph ends where the stickers and the search field do, on the title's middle
        const glyph = clear.querySelector("svg")!.getBoundingClientRect();
        const title = within(recent).getByRole("heading").getBoundingClientRect();
        const search = screen.getByRole("textbox", { name: "Search" }).parentElement!.getBoundingClientRect();
        expect([glyph.width, glyph.right]).toEqual([16, search.right]);
        expect(glyph.top + glyph.height / 2).toBe(title.top + title.height / 2);

        await userEvent.click(clear);
        expect(vm.clearRecent).toHaveBeenCalled();
    });

    it("says when a search finds nothing", () => {
        renderPicker({ query: "zebra", sections: [] });

        expect(screen.getByText("No stickers found")).toBeVisible();
        expect(screen.queryByRole("grid")).toBeNull();
    });

    it("ends the strip with Create a pack", async () => {
        const { vm } = renderPicker();
        await userEvent.click(screen.getByRole("button", { name: "Create a pack" }));
        expect(vm.createPack).toHaveBeenCalled();
    });

    it("says what to do when there are no packs yet, with Create a pack", async () => {
        const { vm } = renderPicker({ tabs: [], sections: [] });
        expect(screen.getByText("No sticker packs yet")).toBeVisible();
        expect(
            screen.getByText("Create a pack from your own pictures, or click a sticker in a chat to add its pack."),
        ).toBeVisible();
        await userEvent.click(screen.getByRole("button", { name: "Create a pack" }));
        expect(vm.createPack).toHaveBeenCalled();
    });
});
