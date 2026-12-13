/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import userEvent from "@testing-library/user-event";
import { act, render, screen, within } from "@test-utils";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
// The layout assertions need the real spacing tokens, Compound's pill radius and Telement's radius tokens
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import compoundWebStyles from "@vector-im/compound-web/dist/style.css?inline";
import "../../tokens.css";

import {
    StickerPackSheetView,
    type StickerPackSheetViewActions,
    type StickerPackSheetViewModel,
    type StickerPackSheetViewSnapshot,
} from "./StickerPackSheetView";
import { ballVideoSticker, emojiImage, emojiStickers } from "../stickers-mock";

const SNAPSHOT: StickerPackSheetViewSnapshot = {
    title: "Party time",
    stickers: emojiStickers(["🎉", "🎊", "🎈", "🎂", "🎁", "🎆", "🪩"]),
    action: { kind: "add", label: "Add 7 stickers" },
    note: "Saved to your own packs. Later changes in Weekend hikes won't reach your copy.",
    canEdit: false,
    canDelete: false,
    canShare: false,
    canCopyLink: false,
    canStopSharing: false,
    canSend: true,
    busy: false,
    animation: "loop",
};

class TestSheetViewModel implements StickerPackSheetViewModel {
    private readonly listeners = new Set<() => void>();
    public readonly close = vi.fn();
    public readonly send = vi.fn<StickerPackSheetViewActions["send"]>();
    public readonly runAction = vi.fn();
    public readonly editPack = vi.fn();
    public readonly deletePack = vi.fn();
    public readonly sharePack = vi.fn();
    public readonly copyLink = vi.fn();
    public readonly stopSharing = vi.fn();
    public readonly toggleFavorite = vi.fn();

    public constructor(private snapshot: StickerPackSheetViewSnapshot) {}

    public getSnapshot = (): StickerPackSheetViewSnapshot => this.snapshot;

    public subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    public update(changes: Partial<StickerPackSheetViewSnapshot>): void {
        this.snapshot = { ...this.snapshot, ...changes };
        act(() => this.listeners.forEach((listener) => listener()));
    }
}

const renderSheet = (changes: Partial<StickerPackSheetViewSnapshot> = {}) => {
    const vm = new TestSheetViewModel({ ...SNAPSHOT, ...changes });
    const result = render(<StickerPackSheetView vm={vm} titleId="sheet-title" />);
    return { vm, ...result };
};

describe("StickerPackSheetView", () => {
    const compoundWebLayer = document.createElement("style");
    beforeAll(() => {
        compoundWebLayer.textContent = `@layer compound-web { ${compoundWebStyles} }`;
        document.head.append(compoundWebLayer);
    });
    afterAll(() => compoundWebLayer.remove());

    it("shows the pack's name between × and nothing, its stickers in rows of five, and an accent pill to add it", async () => {
        const { vm } = renderSheet();

        expect(screen.getByRole("heading", { name: "Party time" })).toHaveAttribute("id", "sheet-title");
        expect(screen.queryByRole("button", { name: "Pack options" })).toBeNull();
        const stickers = screen.getAllByRole("button", { name: /^[^\w\s]+$/u });
        expect(stickers).toHaveLength(7);
        const rects = stickers.map((sticker) => sticker.getBoundingClientRect());
        expect(rects.slice(0, 5).every((rect) => rect.top === rects[0].top)).toBe(true);
        expect(rects[5].top).toBe(rects[0].top + 64);
        expect([rects[0].width, rects[0].height]).toEqual([64, 64]);
        expect(screen.getByText(SNAPSHOT.note!)).toBeVisible();

        const add = screen.getByRole("button", { name: "Add 7 stickers" });
        expect(add.getBoundingClientRect().height).toBe(36);
        await userEvent.click(add);
        expect(vm.runAction).toHaveBeenCalled();
        await userEvent.click(screen.getByRole("button", { name: "Close" }));
        expect(vm.close).toHaveBeenCalled();
    });

    it("rounds its corners concentric with its 36px buttons and pill", () => {
        const { container } = renderSheet();
        const sheet = container.firstElementChild!;

        const radius = getComputedStyle(sheet);
        expect([radius.borderTopLeftRadius, radius.borderBottomLeftRadius]).toEqual(["26px", "34px"]);
        const close = screen.getByRole("button", { name: "Close" }).getBoundingClientRect();
        const box = sheet.getBoundingClientRect();
        expect([close.top - box.top, close.left - box.left, close.width]).toEqual([8, 8, 36]);
        const pill = screen.getByRole("button", { name: "Add 7 stickers" }).getBoundingClientRect();
        expect([box.bottom - pill.bottom, pill.left - box.left]).toEqual([16, 16]);
        // Stickers scroll away under the buttons through a fade
        const footer = screen.getByRole("button", { name: "Add 7 stickers" }).parentElement!;
        expect(getComputedStyle(footer, "::before").content).not.toBe("none");
    });

    it("sends the sticker clicked, unless it can't send from here", async () => {
        const { vm, unmount } = renderSheet();
        await userEvent.click(screen.getByRole("button", { name: "🎈" }));
        expect(vm.send).toHaveBeenCalledWith("2-🎈");
        unmount();

        renderSheet({ canSend: false });
        expect(screen.queryByRole("button", { name: "🎈" })).toBeNull();
        expect(screen.getByRole("img", { name: "🎈" })).toBeVisible();
    });

    it("removes an added pack with red text, and keeps the button off while it works", async () => {
        const { vm } = renderSheet({ action: { kind: "remove", label: "Remove 7 stickers" }, note: undefined });
        const remove = screen.getByRole("button", { name: "Remove 7 stickers" });

        expect(getComputedStyle(remove).backgroundColor).toBe("rgba(0, 0, 0, 0)");
        await userEvent.click(remove);
        expect(vm.runAction).toHaveBeenCalledTimes(1);
        vm.update({ busy: true });
        expect(remove).toBeDisabled();
    });

    it("offers a pack the user made Edit pack, and Delete pack in its menu", async () => {
        const { vm } = renderSheet({ action: undefined, note: undefined, canEdit: true, canDelete: true });

        await userEvent.click(screen.getByRole("button", { name: "Edit pack" }));
        expect(vm.editPack).toHaveBeenCalled();
        await userEvent.click(screen.getByRole("button", { name: "Pack options" }));
        await userEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "Delete pack" }));
        expect(vm.deletePack).toHaveBeenCalled();
    });

    it("offers to share a pack the user made, before deleting it", async () => {
        const { vm } = renderSheet({
            action: undefined,
            note: undefined,
            canEdit: true,
            canDelete: true,
            canShare: true,
        });

        await userEvent.click(screen.getByRole("button", { name: "Pack options" }));
        const menu = await screen.findByRole("menu");
        expect(
            within(menu)
                .getAllByRole("menuitem")
                .map((item) => item.textContent),
        ).toEqual(["Share pack", "Delete pack"]);
        await userEvent.click(within(menu).getByRole("menuitem", { name: "Share pack" }));
        expect(vm.sharePack).toHaveBeenCalled();
    });

    it("offers to copy a shared pack's link, and its maker to stop sharing it", async () => {
        const { vm } = renderSheet({
            action: undefined,
            note: undefined,
            canEdit: true,
            canDelete: true,
            canCopyLink: true,
            canStopSharing: true,
        });

        await userEvent.click(screen.getByRole("button", { name: "Pack options" }));
        const menu = await screen.findByRole("menu");
        expect(
            within(menu)
                .getAllByRole("menuitem")
                .map((item) => item.textContent),
        ).toEqual(["Copy link", "Stop sharing", "Delete pack"]);
        await userEvent.click(within(menu).getByRole("menuitem", { name: "Copy link" }));
        expect(vm.copyLink).toHaveBeenCalled();
        await userEvent.click(screen.getByRole("button", { name: "Pack options" }));
        await userEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "Stop sharing" }));
        expect(vm.stopSharing).toHaveBeenCalled();
    });

    it("offers someone else's shared pack only Copy link in its menu", async () => {
        renderSheet({ canCopyLink: true });

        await userEvent.click(screen.getByRole("button", { name: "Pack options" }));
        expect(
            within(await screen.findByRole("menu"))
                .getAllByRole("menuitem")
                .map((item) => item.textContent),
        ).toEqual(["Copy link"]);
    });

    it("has no menu for a pack it can do nothing more with", () => {
        renderSheet();

        expect(screen.queryByRole("button", { name: "Pack options" })).toBeNull();
    });

    it("shows a spinner while the pack loads", () => {
        renderSheet({ title: "Sticker pack", stickers: [], action: undefined, note: undefined, loading: true });

        expect(screen.getByRole("heading", { name: "Sticker pack" })).toBeVisible();
        expect(screen.getByLabelText("Loading…")).toBeVisible();
        expect(screen.queryByRole("button", { name: "Add to favorites" })).toBeNull();
    });

    it("says why a linked pack isn't there, without a sticker or Add to favorites", () => {
        renderSheet({
            title: "Sticker pack",
            stickers: [],
            single: { emoji: "", explanation: "This pack couldn't be loaded." },
            action: undefined,
            note: undefined,
        });

        expect(screen.getByText("This pack couldn't be loaded.")).toBeVisible();
        expect(screen.queryByRole("button", { name: "Add to favorites" })).toBeNull();
        expect(screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Close"]);
    });

    it("has no buttons at the bottom for a pack it can't edit", () => {
        renderSheet({ action: undefined, note: undefined, canDelete: true });

        expect(screen.queryByRole("button", { name: "Edit pack" })).toBeNull();
        expect(screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(
            expect.arrayContaining(["Close", "Pack options"]),
        );
    });

    it("shows a sticker whose pack isn't there alone, large, with its emoji, why, and Add to favorites", async () => {
        const { vm } = renderSheet({
            title: "Sticker",
            stickers: [{ id: "fox", src: emojiImage("🦊"), label: "🦊" }],
            single: { emoji: "🦊", explanation: "This pack isn't shared. Ask Mira to share it.", favorite: false },
            action: undefined,
            note: undefined,
        });

        expect(screen.getByRole("heading", { name: "Sticker" })).toBeVisible();
        const sticker = screen.getByRole("button", { name: "🦊" }).getBoundingClientRect();
        expect([sticker.width, sticker.height]).toEqual([160, 160]);
        expect(screen.getByText("This pack isn't shared. Ask Mira to share it.")).toBeVisible();
        // The fade over stickers scrolling away under the buttons would cover the explanation's last line
        const footer = screen.getByRole("button", { name: "Add to favorites" }).parentElement!;
        expect(getComputedStyle(footer, "::before").content).toBe("none");
        await userEvent.click(screen.getByRole("button", { name: "Add to favorites" }));
        expect(vm.toggleFavorite).toHaveBeenCalled();
        vm.update({ single: { emoji: "🦊", explanation: "", favorite: true } });
        expect(screen.getByRole("button", { name: "Remove from favorites" })).toBeVisible();
    });

    it("plays a video sticker in a video while it moves, and shows its still otherwise", async () => {
        const ball = ballVideoSticker();
        const { vm } = renderSheet({ stickers: [ball] });
        const button = screen.getByRole("button", { name: "⚽" });
        expect(button.querySelector("video")).toHaveAttribute("src", ball.src);

        vm.update({ animation: "hover" });
        expect(button.querySelector("img")).toHaveAttribute("src", ball.stillSrc);
        await userEvent.hover(button);
        expect(button.querySelector("video")).toHaveAttribute("src", ball.src);
    });

    it("links to a pack outside Matrix", () => {
        renderSheet({
            title: "Sticker",
            stickers: emojiStickers(["🐸"]),
            single: { emoji: "🐸", explanation: "Elsewhere", favorite: false, link: "https://t.me/addstickers/frogs" },
            action: undefined,
            note: undefined,
        });

        expect(screen.getByRole("link", { name: "Open the pack" })).toHaveAttribute(
            "href",
            "https://t.me/addstickers/frogs",
        );
    });
});
