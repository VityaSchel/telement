/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

import SettingsStore from "../SettingsStore";
import { SettingLevel } from "../SettingLevel";

describe("ReducedMotionController", () => {
    const reduceMotion = (reduce: boolean): void => {
        vi.spyOn(window, "matchMedia").mockImplementation(
            (query) => ({ matches: reduce && query.includes("reduce") }) as MediaQueryList,
        );
    };

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each(["autoplayGifs", "Stickers.loopAnimated", "showChatEffects"] as const)(
        "turns %s off when the system asks for reduced motion",
        (setting) => {
            reduceMotion(false);
            expect(SettingsStore.getValue(setting)).toBe(true);

            reduceMotion(true);
            expect(SettingsStore.getValue(setting)).toBe(false);
        },
    );

    it.each(["autoplayGifs", "Stickers.loopAnimated", "showChatEffects"] as const)(
        "disables %s with a caption saying why while the system asks for reduced motion",
        (setting) => {
            reduceMotion(false);
            expect(SettingsStore.canSetValue(setting, null, SettingLevel.DEVICE)).toBe(true);
            expect(SettingsStore.disabledMessage(setting)).toBeUndefined();

            reduceMotion(true);
            expect(SettingsStore.canSetValue(setting, null, SettingLevel.DEVICE)).toBe(false);
            expect(SettingsStore.disabledMessage(setting)).toBe("Off while your system is set to reduce motion.");
        },
    );
});
