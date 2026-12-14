/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import userEvent from "@testing-library/user-event";
import { userEvent as browserUser } from "vitest/browser";
import { fireEvent, render, screen, waitFor, within } from "@test-utils";
import { describe, expect, it, vi } from "vitest";
// The layout assertions need the real spacing tokens and Telement's radius and control size tokens
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "../../tokens.css";

import {
    GifPickerView,
    type GifPickerViewActions,
    type GifPickerViewModel,
    type GifPickerViewSnapshot,
} from "./GifPickerView";
import { gifImage, MOCK_GIF_TABS, mockGifs } from "../gifs-mock";
import { TestViewModel } from "../../../test/utils/TestViewModel";

const SNAPSHOT: GifPickerViewSnapshot = {
    tabs: MOCK_GIF_TABS,
    selectedTab: "trending",
    query: "",
    gifs: mockGifs(8),
    status: "ready",
    more: "none",
    showsSavedGifs: false,
    showPrivacyNotice: false,
    animation: "loop",
};

class TestGifPickerViewModel extends TestViewModel<GifPickerViewSnapshot> implements GifPickerViewModel {
    public readonly selectTab = vi.fn<GifPickerViewActions["selectTab"]>();
    public readonly search = vi.fn<GifPickerViewActions["search"]>((query) => this.update({ query }));
    public readonly submitSearch = vi.fn();
    public readonly send = vi.fn<GifPickerViewActions["send"]>();
    public readonly removeSavedGif = vi.fn<GifPickerViewActions["removeSavedGif"]>();
    public readonly loadMore = vi.fn();
    public readonly retry = vi.fn();
    public readonly dismissPrivacyNotice = vi.fn();
}

const renderPicker = (changes: Partial<GifPickerViewSnapshot> = {}) => {
    const vm = new TestGifPickerViewModel({ ...SNAPSHOT, ...changes });
    const result = render(
        <div style={{ width: 340 }}>
            <GifPickerView vm={vm} />
        </div>,
    );
    return { vm, ...result };
};

const gifButton = (label: string): Promise<HTMLElement> => screen.findByRole("button", { name: label });

describe("GifPickerView", () => {
    it("lays the GIFs out in three columns of 100px cells, 2px apart, spanning the search's width", async () => {
        renderPicker();
        await gifButton("GIF 8");

        const rows = within(screen.getByRole("grid")).getAllByRole("row");
        expect(rows.map((row) => within(row).getAllByRole("gridcell").length)).toEqual([3, 3, 2]);
        const search = screen.getByRole("textbox", { name: "Search GIFs" }).parentElement!.getBoundingClientRect();
        const [first, second, third] = within(rows[0])
            .getAllByRole("gridcell")
            .map((cell) => cell.getBoundingClientRect());
        const below = within(rows[1]).getAllByRole("gridcell")[0].getBoundingClientRect();

        expect(first.top - search.bottom).toBe(8);
        expect(first.left).toBe(search.left);
        expect(third.right).toBeCloseTo(search.right, 1);
        expect([first.height, second.height, third.height]).toEqual([100, 100, 100]);
        expect(second.left - first.right).toBeCloseTo(2, 0);
        expect(third.left - second.right).toBeCloseTo(2, 0);
        expect(below.top - first.bottom).toBe(2);
        expect(first.width).toBeCloseTo((324 - 4) / 3, 0);
    });

    it("crops each GIF to fill its square-cornered cell", async () => {
        renderPicker();
        const button = await gifButton("GIF 1");
        const image = button.querySelector("img")!;

        expect(getComputedStyle(image).objectFit).toBe("cover");
        expect(image.getBoundingClientRect().height).toBe(100);
        expect(getComputedStyle(button).borderRadius).toBe("0px");
        expect(image).toHaveAttribute("alt", "");
    });

    it("offers the user's GIFs, Trending and the emoji in the strip, marking the list shown", async () => {
        const { vm } = renderPicker();
        const strip = screen.getByRole("tablist", { name: "GIF lists" });

        expect(
            within(strip)
                .getAllByRole("tab")
                .map((tab) => tab.getAttribute("aria-label")),
        ).toEqual(MOCK_GIF_TABS.map((tab) => tab.label));
        expect(within(strip).getByRole("tab", { name: "laugh" })).toHaveTextContent("😂");
        expect(within(strip).getByRole("tab", { name: "laugh" })).not.toHaveAttribute("title");
        expect(within(strip).getByRole("tab", { name: "Trending" })).toHaveAttribute("title", "Trending");
        expect(within(strip).getByRole("tab", { name: "Trending" })).toHaveAttribute("aria-selected", "true");
        // 36px tabs 8px from the top and the start, so the drawer's corners are concentric with them
        const picker = screen.getByRole("region", { name: "GIFs" }).getBoundingClientRect();
        const first = within(strip).getByRole("tab", { name: "Your GIFs" }).getBoundingClientRect();
        expect([first.width, first.height, first.top - picker.top, first.left - picker.left]).toEqual([36, 36, 8, 8]);

        await userEvent.click(within(strip).getByRole("tab", { name: "fire" }));

        expect(vm.selectTab).toHaveBeenCalledWith("emoji:fire");
    });

    it("sends the GIF clicked", async () => {
        const { vm } = renderPicker();

        await userEvent.click(await gifButton("GIF 5"));

        expect(vm.send).toHaveBeenCalledWith("4-gif");
    });

    it("searches as the user types anywhere, at once with Enter, in GIPHY's 50 characters at most", async () => {
        const { vm } = renderPicker();
        const search = screen.getByRole("textbox", { name: "Search GIFs" });
        within(screen.getByRole("tablist")).getByRole("tab", { name: "Trending" }).focus();

        await userEvent.keyboard("c");

        expect(search).toHaveFocus();
        expect(vm.search).toHaveBeenLastCalledWith("c");
        await userEvent.keyboard("at[Enter]");
        expect(vm.search).toHaveBeenLastCalledWith("cat");
        expect(vm.submitSearch).toHaveBeenCalledTimes(1);
        expect(vm.send).not.toHaveBeenCalled();
        expect(search).toHaveAttribute("maxLength", "50");
    });

    it("marks a GIF with the arrow keys from the search field and sends it with Enter", async () => {
        const { vm } = renderPicker();
        await gifButton("GIF 1");
        await userEvent.click(screen.getByRole("textbox", { name: "Search GIFs" }));

        await userEvent.keyboard("[ArrowDown][ArrowRight]");
        expect(screen.getByRole("textbox", { name: "Search GIFs" })).toHaveFocus();
        await userEvent.keyboard("[Enter]");

        expect(vm.send).toHaveBeenCalledWith("1-gif");
        expect(vm.submitSearch).not.toHaveBeenCalled();
    });

    it("names the GIF the arrows mark from the search field to screen readers, and none before", async () => {
        renderPicker();
        const first = await gifButton("GIF 1");
        const search = screen.getByRole("textbox", { name: "Search GIFs" });

        await userEvent.click(search);
        expect(search).not.toHaveAttribute("aria-activedescendant");

        await userEvent.keyboard("[ArrowDown]");
        expect(search).toHaveFocus();
        expect(search).toHaveAttribute("aria-activedescendant", first.id);
        await userEvent.keyboard("[ArrowRight]");
        expect(search).toHaveAttribute("aria-activedescendant", (await gifButton("GIF 2")).id);
    });

    it("moves through the grid with the arrow keys, down from the strip, and sends with Enter", async () => {
        const { vm } = renderPicker();
        await gifButton("GIF 1");
        within(screen.getByRole("tablist")).getByRole("tab", { name: "Trending" }).focus();

        await userEvent.keyboard("[ArrowDown]");
        expect(await gifButton("GIF 1")).toHaveFocus();
        await userEvent.keyboard("[ArrowDown][ArrowRight]");
        expect(await gifButton("GIF 5")).toHaveFocus();
        await userEvent.keyboard("[Enter]");

        expect(vm.send).toHaveBeenCalledWith("4-gif");
    });

    it("moves between the strip's tabs with the arrow keys, Home and End", async () => {
        const { vm } = renderPicker();
        const strip = screen.getByRole("tablist");
        within(strip).getByRole("tab", { name: "Trending" }).focus();

        await userEvent.keyboard("[ArrowRight]");
        expect(within(strip).getByRole("tab", { name: "laugh" })).toHaveFocus();
        expect(vm.selectTab).toHaveBeenLastCalledWith("emoji:laugh");
        await userEvent.keyboard("[End]");
        expect(within(strip).getByRole("tab", { name: "wow" })).toHaveFocus();
        await userEvent.keyboard("[Home]");
        expect(within(strip).getByRole("tab", { name: "Your GIFs" })).toHaveFocus();
    });

    it("opens no menu on GIPHY's GIFs, not even the browser's, nor from the keyboard", async () => {
        renderPicker();

        const opened = fireEvent.contextMenu(await gifButton("GIF 1"));
        expect(opened).toBe(false);
        expect(screen.queryByRole("menu")).toBeNull();

        (await gifButton("GIF 2")).focus();
        await browserUser.keyboard("{Shift>}{F10}{/Shift}");
        await browserUser.keyboard("{ContextMenu}");
        expect(screen.queryByRole("menu")).toBeNull();
    });

    it("offers to remove one of the user's GIFs on right-click, as the Stickers tab's menu", async () => {
        const { vm } = renderPicker({ selectedTab: "saved", showsSavedGifs: true });

        await userEvent.pointer({ keys: "[MouseRight]", target: await gifButton("GIF 3") });
        const menu = await screen.findByRole("menu", { name: "GIF options" });
        expect(
            within(menu)
                .getAllByRole("menuitem")
                .map((item) => item.textContent),
        ).toEqual(["Remove from GIFs"]);
        await userEvent.click(within(menu).getByRole("menuitem", { name: "Remove from GIFs" }));

        expect(vm.removeSavedGif).toHaveBeenCalledWith("2-gif");
        expect(vm.send).not.toHaveBeenCalled();
        await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    });

    it("opens no menu, nor the browser's, beside the user's GIFs", async () => {
        renderPicker({ selectedTab: "saved", showsSavedGifs: true, gifs: mockGifs(2) });
        await gifButton("GIF 2");

        // The empty third of the only row
        const opened = fireEvent.contextMenu(within(screen.getByRole("grid")).getByRole("row"));

        expect(opened).toBe(false);
        expect(screen.queryByRole("menu")).toBeNull();
    });

    it("opens a GIF's menu from the keyboard with Shift+F10 or the context menu key, as the browser sends them", async () => {
        const { vm } = renderPicker({ selectedTab: "saved", showsSavedGifs: true });
        await gifButton("GIF 1");
        within(screen.getByRole("tablist")).getByRole("tab", { name: "Your GIFs" }).focus();

        await userEvent.keyboard("[ArrowDown][ArrowRight]");
        expect(await gifButton("GIF 2")).toHaveFocus();
        await browserUser.keyboard("{Shift>}{F10}{/Shift}");
        const menu = await screen.findByRole("menu", { name: "GIF options" });
        await waitFor(() => expect(within(menu).getByRole("menuitem", { name: "Remove from GIFs" })).toHaveFocus());
        expect(screen.getAllByRole("menu")).toHaveLength(1);
        await browserUser.keyboard("{Escape}");
        await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
        expect(await gifButton("GIF 2")).toHaveFocus();

        await browserUser.keyboard("{ContextMenu}");
        await screen.findByRole("menu", { name: "GIF options" });
        expect(screen.getAllByRole("menu")).toHaveLength(1);
        await browserUser.keyboard("{Enter}");

        expect(vm.removeSavedGif).toHaveBeenCalledExactlyOnceWith("1-gif");
        expect(vm.send).not.toHaveBeenCalled();
    });

    it("keeps the grid as it was while a GIF's menu is open, even when the user's GIFs change", async () => {
        const { vm } = renderPicker({ selectedTab: "saved", showsSavedGifs: true });
        const target = await gifButton("GIF 3");
        const before = target.getBoundingClientRect();

        await userEvent.pointer({ keys: "[MouseRight]", target });
        await screen.findByRole("menu", { name: "GIF options" });
        // Another device removes the first GIF
        vm.update({ gifs: mockGifs(8).slice(1) });

        // The open menu hides the grid from assistive technologies
        expect(screen.getByRole("button", { name: "GIF 1", hidden: true })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "GIF 3", hidden: true }).getBoundingClientRect()).toEqual(before);
        await userEvent.click(screen.getByRole("menuitem", { name: "Remove from GIFs" }));
        expect(vm.removeSavedGif).toHaveBeenCalledWith("2-gif");

        await waitFor(() => expect(screen.queryByRole("button", { name: "GIF 1" })).toBeNull());
        expect((await gifButton("GIF 3")).getBoundingClientRect().left).toBeLessThan(before.left);
    });

    it("plays the GIFs as it is told: looping, while hovered, or never", async () => {
        const gif = { id: "party", src: gifImage(0), stillSrc: gifImage(1), label: "Party" };
        const { vm } = renderPicker({ gifs: [gif] });
        const image = (await gifButton("Party")).querySelector("img")!;
        expect(image).toHaveAttribute("src", gif.src);

        vm.update({ animation: "hover" });
        expect(image).toHaveAttribute("src", gif.stillSrc);
        await userEvent.hover(image);
        expect(image).toHaveAttribute("src", gif.src);
        await userEvent.unhover(image);
        expect(image).toHaveAttribute("src", gif.stillSrc);

        vm.update({ animation: "still" });
        await userEvent.hover(image);
        expect(image).toHaveAttribute("src", gif.stillSrc);
    });

    it("shows gray cells in rows of three while a list loads", () => {
        renderPicker({ gifs: [], status: "loading" });

        const loading = screen.getByRole("status", { name: "Loading…" });
        const cells = [...loading.children].map((cell) => cell.getBoundingClientRect());
        expect(cells).toHaveLength(12);
        expect(cells[0].height).toBe(100);
        expect(cells[3].top - cells[0].bottom).toBe(2);
        expect(screen.queryByRole("grid")).toBeNull();
    });

    it.each([
        ["noResults", "No GIFs found on GIPHY", false],
        ["rateLimited", "Too many GIF searches right now. Try again in a few minutes.", false],
        ["offline", "You're offline.", true],
        ["unavailable", "GIPHY isn't responding.", true],
        ["badKey", "GIF search isn't available right now.", false],
    ] as const)(
        "says in one line why there are no GIFs (%s), with Retry where it helps",
        async (status, line, retry) => {
            const { vm } = renderPicker({ gifs: [], status });

            expect(screen.getByText(line)).toBeVisible();
            expect(screen.queryByRole("grid")).toBeNull();
            if (retry) {
                await userEvent.click(screen.getByRole("button", { name: "Retry" }));
                expect(vm.retry).toHaveBeenCalled();
            } else {
                expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
            }
        },
    );

    it("asks for more GIFs at the grid's end, shows gray cells while they load, and Retry when they failed", async () => {
        const { vm } = renderPicker({ gifs: mockGifs(3), more: "available" });

        await waitFor(() => expect(vm.loadMore).toHaveBeenCalled());
        vm.update({ more: "loading" });
        const gridId = screen.getByRole("textbox", { name: "Search GIFs" }).getAttribute("aria-controls")!;
        // A row of gray cells after the GIFs, hidden from assistive technologies
        const loadingRow = document.getElementById(gridId)!.querySelector("[aria-hidden]");
        expect(loadingRow?.children).toHaveLength(3);
        expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
        vm.update({ more: "failed" });
        await userEvent.click(screen.getByRole("button", { name: "Retry" }));

        expect(vm.retry).toHaveBeenCalled();
    });

    it("says once that GIPHY sees the searches, until dismissed", async () => {
        const { vm } = renderPicker({ showPrivacyNotice: true });

        expect(screen.getByRole("note")).toHaveTextContent(
            "GIFs come from GIPHY, which sees what you search for and your IP address.",
        );
        await userEvent.click(within(screen.getByRole("note")).getByRole("button", { name: "Dismiss" }));

        expect(vm.dismissPrivacyNotice).toHaveBeenCalled();
    });

    it("names GIPHY nowhere else", async () => {
        renderPicker();
        await gifButton("GIF 1");

        expect(screen.getByRole("region", { name: "GIFs" }).textContent).not.toMatch(/giphy/i);
        expect(screen.getByRole("textbox", { name: "Search GIFs" })).toHaveAttribute("placeholder", "Search GIFs");
    });
});
