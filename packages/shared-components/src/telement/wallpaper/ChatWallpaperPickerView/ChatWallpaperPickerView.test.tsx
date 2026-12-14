/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { composeStories } from "@storybook/react-vite";
import { userEvent } from "vitest/browser";
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "../../tokens.css";

import { act, render, screen } from "@test-utils";
import {
    ChatWallpaperPickerView,
    type ChatWallpaperPickerViewActions,
    type ChatWallpaperPickerViewSnapshot,
} from "./ChatWallpaperPickerView";
import { type ChatWallpaperPresetId } from "../presets";
import * as stories from "./ChatWallpaperPickerView.stories";
import { tokenColor } from "../../../test/utils/styles";
import { TestViewModel } from "../../../test/utils/TestViewModel";

const { BlueChosen } = composeStories(stories);

const NAMES = ["Blue", "Meadow", "Lavender", "Peach", "Pattern only", "None"];

/** A view model of the picker that chooses what it is asked to, with the action to assert on. */
class TestPickerViewModel
    extends TestViewModel<ChatWallpaperPickerViewSnapshot>
    implements ChatWallpaperPickerViewActions
{
    public constructor(selected: ChatWallpaperPresetId = "none") {
        super({ selected, patternUrl: "pattern.svg" });
    }

    public select = vi.fn((selected: ChatWallpaperPresetId) => this.snapshot.merge({ selected }));
}

function preview(id: ChatWallpaperPresetId): HTMLElement {
    return screen.getByTestId(`chat-wallpaper-preview-${id}`);
}

describe("ChatWallpaperPickerView", () => {
    afterEach(() => {
        document.body.classList.remove("cpd-theme-dark");
    });

    it("offers the six wallpapers as one group of radio buttons, the chosen one checked", () => {
        render(<BlueChosen />);
        const group = screen.getByRole("radiogroup", { name: "Chat wallpaper" });
        const radios = screen.getAllByRole("radio");

        expect(group).toContainElement(radios[0]);
        expect(radios.map((radio) => radio.closest("label")!.textContent)).toEqual(NAMES);
        expect(screen.getByRole("radio", { name: "Blue" })).toBeChecked();
        expect(radios.filter((radio) => (radio as HTMLInputElement).checked)).toHaveLength(1);
        expect(new Set(radios.map((radio) => radio.getAttribute("name"))).size).toBe(1);
    });

    it("chooses a wallpaper when its tile is clicked", async () => {
        const vm = new TestPickerViewModel();
        render(<ChatWallpaperPickerView vm={vm} />);

        await userEvent.click(screen.getByText("Peach"));
        expect(vm.select).toHaveBeenCalledWith("peach");
        expect(screen.getByRole("radio", { name: "Peach" })).toBeChecked();

        await userEvent.click(preview("none"));
        expect(vm.select).toHaveBeenLastCalledWith("none");
    });

    it("reaches the chosen tile with Tab and chooses others with the arrow keys", async () => {
        const vm = new TestPickerViewModel("meadow");
        render(
            <>
                <button>Before</button>
                <ChatWallpaperPickerView vm={vm} />
            </>,
        );

        await userEvent.click(screen.getByRole("button", { name: "Before" }));
        await userEvent.keyboard("{Tab}");
        expect(screen.getByRole("radio", { name: "Meadow" })).toHaveFocus();

        await userEvent.keyboard("{ArrowRight}");
        expect(vm.select).toHaveBeenLastCalledWith("lavender");
        await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
        expect(vm.select).toHaveBeenLastCalledWith("blue");
        expect(screen.getByRole("radio", { name: "Blue" })).toBeChecked();
    });

    it("rings the focused tile apart from the chosen tile's own ring", async () => {
        render(<BlueChosen />);
        await act(async () => screen.getByRole("radio", { name: "Blue" }).focus());
        await userEvent.keyboard("{ArrowRight}{ArrowLeft}");
        const tile = screen.getByRole("radio", { name: "Blue" }).closest("label")!;

        expect(getComputedStyle(preview("blue")).outlineColor).toBe(tokenColor("--cpd-color-border-accent-primary"));
        expect(getComputedStyle(preview("blue")).outlineOffset).toBe("2px");
        expect(getComputedStyle(tile).outlineStyle).toBe("solid");
        expect(getComputedStyle(tile).outlineColor).toBe(tokenColor("--cpd-color-border-focused"));
        expect(getComputedStyle(tile).outlineOffset).toBe("6px");
    });

    it("draws each tile 84 × 112 with its name under it, 12px from the next tile", () => {
        render(<BlueChosen />);
        const blue = preview("blue").getBoundingClientRect();
        const meadow = preview("meadow").getBoundingClientRect();
        const name = screen.getByText("Blue").getBoundingClientRect();

        expect([blue.width, blue.height]).toEqual([84, 112]);
        expect(meadow.left - blue.right).toBe(12);
        expect(meadow.top).toBe(blue.top);
        expect(name.top - blue.bottom).toBe(8);
        expect(preview("peach").getBoundingClientRect().top).toBe(blue.top);
        expect(preview("none").getBoundingClientRect().top).toBe(blue.top);
    });

    it("previews each wallpaper, None as the page with a crossed-out circle, and checks the chosen one", () => {
        render(<BlueChosen />);

        for (const id of ["blue", "meadow", "lavender", "peach", "pattern"] as const) {
            expect(preview(id).querySelector("[aria-hidden=true] > [data-scheme=light]")).not.toBeNull();
        }
        expect(preview("none").querySelector("[data-scheme]")).toBeNull();
        expect(preview("none").querySelector("svg")).not.toBeNull();
        expect(preview("blue").querySelectorAll("svg")).toHaveLength(1);
        expect(preview("meadow").querySelector("svg")).toBeNull();
    });

    it("previews the dark versions in dark themes", () => {
        document.body.classList.add("cpd-theme-dark");
        render(<BlueChosen />);
        const looks = [...preview("blue").querySelectorAll<HTMLElement>("[data-scheme]")];

        expect(
            looks.filter((look) => getComputedStyle(look).display !== "none").map((look) => look.dataset.scheme),
        ).toEqual(["dark"]);
    });

    it("previews on the timeline's page color, not that of the card it is in", () => {
        document.body.classList.add("cpd-theme-dark");
        render(
            <div style={{ ["--cpd-color-bg-canvas-default" as string]: "rgb(1, 2, 3)" }}>
                <ChatWallpaperPickerView vm={new TestPickerViewModel("blue")} />
            </div>,
        );
        const page = tokenColor("--cpd-color-theme-bg");
        const cover = preview("blue").querySelector("[data-scheme=dark] > div")!;
        const ink = preview("pattern").querySelector("[data-scheme=dark]")!;

        expect(getComputedStyle(preview("none")).backgroundColor).toBe(page);
        expect(getComputedStyle(cover).backgroundColor).toBe(page);
        expect(getComputedStyle(ink).backgroundColor).toBe(page);
    });
});
