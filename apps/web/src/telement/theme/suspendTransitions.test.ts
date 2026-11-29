/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { suspendTransitions, THEME_SWITCHING_CLASS } from "./suspendTransitions";

describe("suspendTransitions", () => {
    let frames: FrameRequestCallback[];

    function drawFrame(): void {
        const callbacks = frames;
        frames = [];
        callbacks.forEach((callback) => callback(0));
    }

    beforeEach(() => {
        frames = [];
        vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => frames.push(callback));
    });

    afterEach(() => {
        vi.restoreAllMocks();
        document.documentElement.classList.remove(THEME_SWITCHING_CLASS);
    });

    it("stops transitions until two frames after it is told the new theme is in place", () => {
        const resume = suspendTransitions();
        expect(document.documentElement.classList.contains(THEME_SWITCHING_CLASS)).toBe(true);

        drawFrame();
        resume();
        drawFrame();
        expect(document.documentElement.classList.contains(THEME_SWITCHING_CLASS)).toBe(true);

        drawFrame();
        expect(document.documentElement.classList.contains(THEME_SWITCHING_CLASS)).toBe(false);
    });

    it("keeps transitions stopped until the last of two overlapping switches is in place", () => {
        const resumeFirst = suspendTransitions();
        const resumeSecond = suspendTransitions();

        resumeFirst();
        drawFrame();
        drawFrame();
        expect(document.documentElement.classList.contains(THEME_SWITCHING_CLASS)).toBe(true);

        resumeSecond();
        drawFrame();
        drawFrame();
        expect(document.documentElement.classList.contains(THEME_SWITCHING_CLASS)).toBe(false);
    });

    it("counts a switch once however often it is told the theme is in place", () => {
        const resumeFirst = suspendTransitions();
        const resumeSecond = suspendTransitions();

        resumeFirst();
        resumeFirst();
        drawFrame();
        drawFrame();
        expect(document.documentElement.classList.contains(THEME_SWITCHING_CLASS)).toBe(true);

        resumeSecond();
        drawFrame();
        drawFrame();
        expect(document.documentElement.classList.contains(THEME_SWITCHING_CLASS)).toBe(false);
    });
});
