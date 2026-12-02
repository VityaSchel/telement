/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { composeStories } from "@storybook/react-vite";
import userEvent from "@testing-library/user-event";
import { act, fireEvent, render, screen } from "@test-utils";
import { describe, expect, it, vi } from "vitest";
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "../../../tokens.css";

import * as stories from "./PlaybackSpeedButtonView.stories";
import {
    PlaybackSpeedButton,
    PlaybackSpeedButtonView,
    type PlaybackSpeedButtonViewModel,
    type PlaybackSpeedButtonViewSnapshot,
} from "./PlaybackSpeedButtonView";

const { Default, Faster } = composeStories(stories);

class TestPlaybackSpeedViewModel implements PlaybackSpeedButtonViewModel {
    private readonly listeners = new Set<() => void>();
    public readonly onClick = vi.fn<() => void>();

    public constructor(private snapshot: PlaybackSpeedButtonViewSnapshot) {}

    public getSnapshot = (): PlaybackSpeedButtonViewSnapshot => this.snapshot;

    public subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    public update(speed: number): void {
        this.snapshot = { speed };
        act(() => this.listeners.forEach((listener) => listener()));
    }
}

describe("PlaybackSpeedButtonView", () => {
    it.each([
        ["default", Default],
        ["faster", Faster],
    ])("matches snapshot for %s story", (_name, Story) => {
        const { container } = render(<Story />);
        expect(container).toMatchSnapshot();
    });

    it.each([
        [1, "1×"],
        [1.5, "1.5×"],
        [2, "2×"],
        [3, "3×"],
    ])("shows %s× as %s, named for screen readers", (speed, text) => {
        render(<PlaybackSpeedButtonView vm={new TestPlaybackSpeedViewModel({ speed })} />);

        const pill = screen.getByRole("button", { name: `Playback speed: ${text}` });
        expect(pill).toHaveTextContent(text);
    });

    it("moves to the next speed on a click, from the keyboard too", async () => {
        const vm = new TestPlaybackSpeedViewModel({ speed: 1 });
        render(<PlaybackSpeedButtonView vm={vm} />);
        const pill = screen.getByRole("button");

        await userEvent.click(pill);
        expect(vm.onClick).toHaveBeenCalledTimes(1);

        pill.focus();
        await userEvent.keyboard("{Enter}");
        await userEvent.keyboard(" ");
        expect(vm.onClick).toHaveBeenCalledTimes(3);
    });

    it("keeps Enter and Space from the player around it, which plays or pauses on Space", () => {
        const onPlayerKeyDown = vi.fn();
        render(
            <div onKeyDown={onPlayerKeyDown}>
                <PlaybackSpeedButtonView vm={new TestPlaybackSpeedViewModel({ speed: 1 })} />
            </div>,
        );
        const pill = screen.getByRole("button");

        fireEvent.keyDown(pill, { key: " " });
        fireEvent.keyDown(pill, { key: "Enter" });
        expect(onPlayerKeyDown).not.toHaveBeenCalled();

        fireEvent.keyDown(pill, { key: "ArrowRight" });
        expect(onPlayerKeyDown).toHaveBeenCalledTimes(1);
    });

    it("reads the new speed out once it was clicked, and only from the pill that was", async () => {
        const clicked = new TestPlaybackSpeedViewModel({ speed: 1 });
        const other = new TestPlaybackSpeedViewModel({ speed: 1 });
        render(
            <>
                <PlaybackSpeedButtonView vm={clicked} />
                <PlaybackSpeedButtonView vm={other} />
            </>,
        );
        const [first, second] = screen.getAllByRole("status");
        expect(first).toHaveTextContent("");

        await userEvent.click(screen.getAllByRole("button")[0]);
        clicked.update(1.5);
        other.update(1.5);

        expect(first).toHaveTextContent("Playback speed: 1.5×");
        expect(second).toHaveTextContent("");
        expect(screen.getAllByRole("button", { name: "Playback speed: 1.5×" })).toHaveLength(2);
    });

    it("is a 20px pill as wide at every speed, so that what is before it keeps its place", () => {
        const vm = new TestPlaybackSpeedViewModel({ speed: 1 });
        render(<PlaybackSpeedButtonView vm={vm} />);
        const pill = screen.getByRole("button");
        const widths = [1, 1.5, 2, 3].map((speed) => {
            vm.update(speed);
            return pill.getBoundingClientRect().width;
        });

        expect(pill.getBoundingClientRect().height).toBe(20);
        expect(widths).toEqual([36, 36, 36, 36]);
    });

    it("takes the dark fill and white text of the badges over a video", () => {
        render(<PlaybackSpeedButton speed={2} overMedia />);
        const pill = screen.getByRole("button", { name: "Playback speed: 2×" });

        expect(getComputedStyle(pill).color).toBe("rgb(255, 255, 255)");
        expect(getComputedStyle(pill).backgroundColor).toBe("rgba(0, 0, 0, 0.55)");
    });
});
