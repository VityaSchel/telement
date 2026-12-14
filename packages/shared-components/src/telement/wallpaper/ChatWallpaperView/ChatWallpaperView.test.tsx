/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { composeStories } from "@storybook/react-vite";
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "../../tokens.css";

import { act, render, screen } from "@test-utils";
import { ChatWallpaperView, type ChatWallpaperViewModel, type ChatWallpaperViewSnapshot } from "./ChatWallpaperView";
import { GRADIENT_SIZE, paintGradient } from "../gradient";
import { CHAT_WALLPAPER_PRESETS } from "../presets";
import * as stories from "./ChatWallpaperView.stories";
import { tokenColor } from "../../../test/utils/styles";
import { TestViewModel } from "../../../test/utils/TestViewModel";

const { Blue, PatternOnly } = composeStories(stories);

class TestChatWallpaperViewModel extends TestViewModel<ChatWallpaperViewSnapshot> implements ChatWallpaperViewModel {
    public constructor(snapshot: Partial<ChatWallpaperViewSnapshot> = {}) {
        super({ preset: "blue", step: 0, patternUrl: "pattern.svg", ...snapshot });
    }
}

function renderInTimeline(vm: ChatWallpaperViewModel): HTMLElement {
    const { container } = render(
        <div style={{ position: "relative", isolation: "isolate", width: 300, height: 200 }}>
            <ChatWallpaperView vm={vm} />
            <p>Hello</p>
        </div>,
    );
    return container.firstElementChild as HTMLElement;
}

/** The version of the wallpaper that is shown. */
function shownLook(): HTMLElement {
    const looks = [...screen.getByTestId("chat-wallpaper").children] as HTMLElement[];
    const shown = looks.filter((look) => getComputedStyle(look).display !== "none");
    expect(shown).toHaveLength(1);
    return shown[0];
}

function canvasPixels(look: HTMLElement): Uint8ClampedArray {
    const canvas = look.querySelector("canvas")!;
    return canvas.getContext("2d")!.getImageData(0, 0, GRADIENT_SIZE, GRADIENT_SIZE).data;
}

/** Blue's light gradient at a phase, as the light version paints it. */
function gradientAt(phase: number): Uint8ClampedArray {
    const look = CHAT_WALLPAPER_PRESETS.blue.light;
    if (look.mode === "ink") throw new Error("Blue has a gradient");
    const image = new ImageData(GRADIENT_SIZE, GRADIENT_SIZE);
    paintGradient(image, look.colors, phase);
    return image.data;
}

describe("ChatWallpaperView", () => {
    afterEach(() => {
        document.body.classList.remove("cpd-theme-dark", "cpd-theme-light-hc", "cpd-theme-dark-hc");
        vi.useRealTimers();
    });

    it("fills its container under what the container holds, without taking the pointer or being read", () => {
        const container = renderInTimeline(new TestChatWallpaperViewModel());
        const wallpaper = screen.getByTestId("chat-wallpaper");

        expect(wallpaper.getBoundingClientRect().toJSON()).toEqual(container.getBoundingClientRect().toJSON());
        expect(getComputedStyle(wallpaper).zIndex).toBe("-1");
        expect(getComputedStyle(wallpaper).pointerEvents).toBe("none");
        expect(wallpaper).toHaveAttribute("aria-hidden", "true");
        expect(document.elementFromPoint(10, 10)).not.toBe(wallpaper);
    });

    it("draws nothing for None", () => {
        renderInTimeline(new TestChatWallpaperViewModel({ preset: "none" }));
        expect(screen.queryByTestId("chat-wallpaper")).toBeNull();
    });

    it("tells the timeline whether it is a colored wallpaper or only the pattern", () => {
        const { unmount } = render(<Blue />);
        expect(screen.getByTestId("chat-wallpaper")).toHaveAttribute("data-tl-wallpaper", "gradient");
        unmount();

        render(<PatternOnly />);
        expect(screen.getByTestId("chat-wallpaper")).toHaveAttribute("data-tl-wallpaper", "pattern");
    });

    it("blends the pattern into the gradient at 50%, as a tile 760px tall repeated from the middle", () => {
        renderInTimeline(new TestChatWallpaperViewModel({ patternUrl: "https://example.org/pattern.svg" }));
        const look = shownLook();
        const pattern = look.querySelector("div")!;
        const style = getComputedStyle(pattern);

        expect(look).toHaveAttribute("data-scheme", "light");
        expect(style.maskImage).toBe('url("https://example.org/pattern.svg")');
        expect(style.maskSize).toBe("auto 760px");
        expect(style.maskRepeat).toBe("repeat");
        expect(style.maskPosition).toBe("50% 50%");
        expect(style.mixBlendMode).toBe("soft-light");
        expect(style.opacity).toBe("0.5");
        expect(style.backgroundColor).toBe("rgb(0, 0, 0)");
        expect(canvasPixels(look)).toEqual(gradientAt(0));
    });

    it("cuts the pattern out of the page's color in dark themes, showing the gradient at 70% through it", () => {
        document.body.classList.add("cpd-theme-dark");
        renderInTimeline(new TestChatWallpaperViewModel());
        const look = shownLook();
        const canvas = look.querySelector("canvas")!;
        const cover = look.querySelector("div")!;

        expect(look).toHaveAttribute("data-scheme", "dark");
        expect(getComputedStyle(look).backgroundColor).toBe("rgb(0, 0, 0)");
        expect(getComputedStyle(canvas).opacity).toBe("0.7");
        expect(getComputedStyle(cover).maskComposite).toBe("exclude, exclude");
        expect(getComputedStyle(cover).backgroundColor).toBe(tokenColor("--cpd-color-bg-canvas-default"));
    });

    it("draws no wallpaper in high contrast themes", () => {
        for (const theme of ["cpd-theme-light-hc", "cpd-theme-dark-hc"]) {
            document.body.classList.add(theme);
            const { unmount } = render(<Blue />);
            expect(getComputedStyle(screen.getByTestId("chat-wallpaper")).display).toBe("none");
            unmount();
            document.body.classList.remove(theme);
        }
    });

    it("moves the gradient to a new step over half a second, even one that comes mid-move, and then stops", async () => {
        vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
        const vm = new TestChatWallpaperViewModel();
        renderInTimeline(vm);
        const look = shownLook();

        vm.update({ step: 1 });
        expect(canvasPixels(look)).toEqual(gradientAt(0));

        await act(async () => vi.advanceTimersByTime(200));
        const moving = canvasPixels(look);
        expect(moving).not.toEqual(gradientAt(0));
        expect(moving).not.toEqual(gradientAt(1));

        vm.update({ step: 2 });
        await act(async () => vi.advanceTimersByTime(600));
        expect(canvasPixels(look)).toEqual(gradientAt(2));
        expect(vi.getTimerCount()).toBe(0);
    });

    it("starts a colored wallpaper chosen after Pattern only at the step reached meanwhile, without moving", () => {
        vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
        const vm = new TestChatWallpaperViewModel({ preset: "pattern" });
        renderInTimeline(vm);

        vm.update({ step: 3 });
        vm.update({ preset: "blue" });
        expect(canvasPixels(shownLook())).toEqual(gradientAt(3));
        expect(vi.getTimerCount()).toBe(0);
    });
});
