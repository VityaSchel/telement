/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { createRef, type KeyboardEvent } from "react";
import userEvent from "@testing-library/user-event";
import { act, render, screen } from "@test-utils";
import { describe, expect, it, vi } from "vitest";
// The layout assertions need the real spacing tokens and Telement's radius tokens
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "../../tokens.css";

import {
    StickerSuggestionsView,
    type StickerSuggestionsHandle,
    type StickerSuggestionsViewActions,
    type StickerSuggestionsViewModel,
    type StickerSuggestionsViewSnapshot,
} from "./StickerSuggestionsView";
import { ballVideoSticker, emojiStickers } from "../stickers-mock";

const STICKERS = emojiStickers(["😂", "🤣", "😹", "😭", "🙈", "🤪", "😆"]);

/** A view model whose picked sticker follows `select`, as the app's does. */
class TestStickerSuggestionsViewModel implements StickerSuggestionsViewModel {
    private readonly listeners = new Set<() => void>();
    public readonly select = vi.fn<StickerSuggestionsViewActions["select"]>((selectedId) =>
        this.update({ selectedId }),
    );
    public readonly send = vi.fn<StickerSuggestionsViewActions["send"]>();
    public readonly dismiss = vi.fn<StickerSuggestionsViewActions["dismiss"]>(() => this.update({ stickers: [] }));

    public constructor(private snapshot: StickerSuggestionsViewSnapshot) {}

    public getSnapshot = (): StickerSuggestionsViewSnapshot => this.snapshot;

    public subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    public update(changes: Partial<StickerSuggestionsViewSnapshot>): void {
        this.snapshot = { ...this.snapshot, ...changes };
        act(() => this.listeners.forEach((listener) => listener()));
    }
}

/**
 * The panel 424px wide (400px of grid inside its 12px insets: five 80px cells a row) over a text field that hands it
 * the keys typed there, as the composer does. Keys the panel leaves alone reach `onFieldKey`.
 */
function renderSuggestions(changes: Partial<StickerSuggestionsViewSnapshot> = {}) {
    const vm = new TestStickerSuggestionsViewModel({
        stickers: STICKERS,
        selectedId: null,
        animation: "loop",
        ...changes,
    });
    const handle = createRef<StickerSuggestionsHandle>();
    const onFieldKey = vi.fn<(key: string) => void>();
    const onKeyDown = (event: KeyboardEvent): void => {
        if (handle.current?.handleKeyDown(event.nativeEvent)) event.preventDefault();
        else onFieldKey(event.key);
    };
    const result = render(
        <div style={{ width: 424 }}>
            <div style={{ maxHeight: 120, display: "flex", flexDirection: "column" }}>
                <StickerSuggestionsView vm={vm} ref={handle} />
            </div>
            <input aria-label="Message" onKeyDown={onKeyDown} />
        </div>,
    );
    return { vm, handle, onFieldKey, ...result };
}

const selected = (): string | null =>
    screen
        .queryAllByRole("option")
        .find((option) => option.getAttribute("aria-selected") === "true")
        ?.getAttribute("aria-label") ?? null;

describe("StickerSuggestionsView", () => {
    it("shows nothing without stickers", () => {
        renderSuggestions({ stickers: [] });

        expect(screen.queryByRole("listbox")).toBeNull();
    });

    it("lays the stickers out in rows of square cells of at least 80px sharing the width, each sticker 8px smaller", () => {
        renderSuggestions();

        const options = screen.getAllByRole("option");
        expect(options.map((option) => option.getAttribute("aria-label"))).toEqual([
            "😂",
            "🤣",
            "😹",
            "😭",
            "🙈",
            "🤪",
            "😆",
        ]);
        const cells = options.map((option) => option.getBoundingClientRect());
        expect(cells.slice(0, 5).map((cell) => [cell.width, cell.height])).toEqual(
            Array.from({ length: 5 }, () => [80, 80]),
        );
        expect(cells[5].top).toBe(cells[0].bottom);
        const panel = screen.getByRole("listbox").parentElement!.getBoundingClientRect();
        expect(cells[0].left - panel.left).toBe(12);
        expect(panel.right - cells[4].right).toBe(12);
        const image = options[0].querySelector("img")!.getBoundingClientRect();
        expect([image.width, image.height, image.left - cells[0].left]).toEqual([72, 72, 4]);
    });

    it("stretches the cells to share a width that isn't a multiple of 80px", () => {
        renderSuggestions();
        screen.getByRole("listbox").parentElement!.parentElement!.parentElement!.style.width = "474px";

        const cells = screen.getAllByRole("option").map((option) => option.getBoundingClientRect());
        expect(cells.slice(0, 5).map((cell) => cell.width)).toEqual(Array.from({ length: 5 }, () => 90));
        expect(cells[0].height).toBe(90);
    });

    it("scrolls within the height it is given", () => {
        renderSuggestions();

        const panel = screen.getByRole("listbox").parentElement!;
        expect(panel.getBoundingClientRect().height).toBe(120);
        expect(panel.scrollHeight).toBeGreaterThan(panel.clientHeight);
    });

    it("marks the picked sticker", () => {
        renderSuggestions({ selectedId: STICKERS[2].id });

        expect(selected()).toBe("😹");
        expect(getComputedStyle(screen.getByRole("option", { name: "😹" })).backgroundColor).not.toBe(
            getComputedStyle(screen.getByRole("option", { name: "😂" })).backgroundColor,
        );
    });

    it("sends the sticker clicked, without taking the focus from the text field", async () => {
        const { vm } = renderSuggestions();
        const field = screen.getByRole("textbox", { name: "Message" });
        field.focus();

        await userEvent.click(screen.getByRole("option", { name: "🙈" }));

        expect(vm.send).toHaveBeenCalledWith(STICKERS[4].id);
        expect(field).toHaveFocus();
    });

    it("picks a sticker with the arrow keys typed in the text field: a row up and down, one sticker left and right", async () => {
        const { onFieldKey } = renderSuggestions();
        screen.getByRole("textbox", { name: "Message" }).focus();

        await userEvent.keyboard("{ArrowUp}");
        expect(selected()).toBe("🤪");
        await userEvent.keyboard("{ArrowRight}");
        expect(selected()).toBe("😆");
        await userEvent.keyboard("{ArrowRight}{ArrowUp}");
        expect(selected()).toBe("🤣");
        await userEvent.keyboard("{ArrowUp}{ArrowLeft}{ArrowLeft}");
        expect(selected()).toBe("😂");
        await userEvent.keyboard("{ArrowDown}");
        expect(selected()).toBe("🤪");
        expect(onFieldKey).not.toHaveBeenCalled();

        await userEvent.keyboard("{ArrowDown}");
        expect(selected()).toBeNull();
    });

    it("picks the first sticker with down, and leaves left and right to the caret until one is picked", async () => {
        const { onFieldKey } = renderSuggestions();
        screen.getByRole("textbox", { name: "Message" }).focus();

        await userEvent.keyboard("{ArrowLeft}{ArrowRight}");
        expect(onFieldKey.mock.calls).toEqual([["ArrowLeft"], ["ArrowRight"]]);
        expect(selected()).toBeNull();

        await userEvent.keyboard("{ArrowDown}");
        expect(selected()).toBe("😂");
    });

    it("sends the picked sticker with Enter, and leaves Enter to the text field while none is picked", async () => {
        const { vm, onFieldKey } = renderSuggestions();
        screen.getByRole("textbox", { name: "Message" }).focus();

        await userEvent.keyboard("{Enter}");
        expect(onFieldKey).toHaveBeenCalledWith("Enter");
        expect(vm.send).not.toHaveBeenCalled();

        await userEvent.keyboard("{ArrowDown}{ArrowRight}{Enter}");
        expect(vm.send).toHaveBeenCalledWith(STICKERS[1].id);
        expect(onFieldKey).toHaveBeenCalledTimes(1);
    });

    it("hides with Escape", async () => {
        const { vm, onFieldKey } = renderSuggestions();
        screen.getByRole("textbox", { name: "Message" }).focus();

        await userEvent.keyboard("{Escape}");

        expect(vm.dismiss).toHaveBeenCalled();
        expect(onFieldKey).not.toHaveBeenCalled();
        expect(screen.queryByRole("listbox")).toBeNull();
        await userEvent.keyboard("{Escape}{ArrowUp}");
        expect(onFieldKey.mock.calls).toEqual([["Escape"], ["ArrowUp"]]);
    });

    it("leaves keys with modifiers and keys typed while composing text to the text field", () => {
        const { handle, vm } = renderSuggestions({ selectedId: STICKERS[0].id });
        const key = { key: "Enter", shiftKey: false, ctrlKey: false, altKey: false, metaKey: false };

        expect(handle.current!.handleKeyDown({ ...key, shiftKey: true })).toBe(false);
        expect(handle.current!.handleKeyDown({ ...key, ctrlKey: true })).toBe(false);
        expect(handle.current!.handleKeyDown({ ...key, metaKey: true })).toBe(false);
        expect(handle.current!.handleKeyDown({ ...key, key: "ArrowUp", altKey: true })).toBe(false);
        expect(handle.current!.handleKeyDown({ ...key, isComposing: true })).toBe(false);
        expect(handle.current!.handleKeyDown({ ...key, key: "a" })).toBe(false);
        expect(vm.send).not.toHaveBeenCalled();
        expect(vm.select).not.toHaveBeenCalled();
    });

    it("plays a video sticker in a video while it moves, and shows its still otherwise", async () => {
        const ball = ballVideoSticker();
        const { vm } = renderSuggestions({ stickers: [ball] });
        const option = screen.getByRole("option", { name: "⚽" });
        expect(option.querySelector("video")).toHaveAttribute("src", ball.src);

        vm.update({ animation: "hover" });
        expect(option.querySelector("img")).toHaveAttribute("src", ball.stillSrc);
        await userEvent.hover(option);
        expect(option.querySelector("video")).toHaveAttribute("src", ball.src);
    });

    it("scrolls the picked sticker into view", async () => {
        renderSuggestions({
            stickers: emojiStickers(Array.from({ length: 20 }, (_, i) => String.fromCodePoint(0x1f600 + i))),
        });
        const panel = screen.getByRole("listbox").parentElement!;
        screen.getByRole("textbox", { name: "Message" }).focus();

        await userEvent.keyboard("{ArrowUp}");

        const option = screen.getAllByRole("option")[15].getBoundingClientRect();
        const box = panel.getBoundingClientRect();
        expect(option.top).toBeGreaterThanOrEqual(box.top);
        expect(option.bottom).toBeLessThanOrEqual(box.bottom);
    });
});
