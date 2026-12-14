/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

import SettingsStore from "../../settings/SettingsStore";
import { animationMode, watchAnimationMode } from "./animationMode";
import { prefersReducedMotion } from "./prefersReducedMotion";

describe("animationMode", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each([
        [false, true, "loop"],
        [false, false, "hover"],
        [true, true, "still"],
        [true, false, "still"],
    ])("with reduced motion %s and looping %s, GIFs and animated stickers move as %s", (reduce, loop, animation) => {
        vi.spyOn(window, "matchMedia").mockReturnValue({ matches: reduce } as MediaQueryList);
        const getValue = vi.spyOn(SettingsStore, "getValue").mockReturnValue(loop);

        expect(animationMode("Stickers.loopAnimated")).toBe(animation);
        expect(animationMode("autoplayGifs")).toBe(animation);
        expect(prefersReducedMotion()).toBe(reduce);
        if (!reduce)
            expect(getValue.mock.calls.map(([name]) => name)).toEqual(["Stickers.loopAnimated", "autoplayGifs"]);
    });

    it("watches its setting and the reduced motion preference until stopped", () => {
        const query = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
        vi.spyOn(window, "matchMedia").mockReturnValue(query as unknown as MediaQueryList);
        const watch = vi.spyOn(SettingsStore, "watchSetting").mockReturnValue("watcher");
        const unwatch = vi.spyOn(SettingsStore, "unwatchSetting").mockImplementation(() => {});
        const onChange = vi.fn();

        const stop = watchAnimationMode("autoplayGifs", onChange);
        expect(watch).toHaveBeenCalledWith("autoplayGifs", null, onChange);
        expect(query.addEventListener).toHaveBeenCalledWith("change", onChange);

        stop();
        expect(unwatch).toHaveBeenCalledWith("watcher");
        expect(query.removeEventListener).toHaveBeenCalledWith("change", onChange);
    });
});
