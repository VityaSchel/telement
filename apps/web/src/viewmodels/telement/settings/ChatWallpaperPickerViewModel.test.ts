/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

import SettingsStore from "../../../settings/SettingsStore";
import { SettingLevel } from "../../../settings/SettingLevel";
import { CHAT_WALLPAPER_PATTERN_URL } from "../../../telement/wallpaper/patternUrl";
import { ChatWallpaperPickerViewModel } from "./ChatWallpaperPickerViewModel";

describe("ChatWallpaperPickerViewModel", () => {
    let vm: ChatWallpaperPickerViewModel;

    afterEach(async () => {
        vm.dispose();
        vi.restoreAllMocks();
        await SettingsStore.setValue("ChatWallpaper.preset", null, SettingLevel.DEVICE, null);
    });

    it("starts at None, the default, with the pattern for the previews", () => {
        vm = new ChatWallpaperPickerViewModel();
        expect(vm.getSnapshot()).toEqual({ selected: "none", patternUrl: CHAT_WALLPAPER_PATTERN_URL });
    });

    it("chooses a wallpaper for this device", async () => {
        vm = new ChatWallpaperPickerViewModel();
        await vm.select("lavender");

        expect(vm.getSnapshot().selected).toBe("lavender");
        expect(SettingsStore.getValueAt(SettingLevel.DEVICE, "ChatWallpaper.preset")).toBe("lavender");
    });

    it("shows a choice made elsewhere, such as in another settings dialog", async () => {
        vm = new ChatWallpaperPickerViewModel();
        await SettingsStore.setValue("ChatWallpaper.preset", null, SettingLevel.DEVICE, "peach");
        expect(vm.getSnapshot().selected).toBe("peach");
    });

    it("goes back to the wallpaper that is set when it can't be saved", async () => {
        await SettingsStore.setValue("ChatWallpaper.preset", null, SettingLevel.DEVICE, "blue");
        vm = new ChatWallpaperPickerViewModel();
        vi.spyOn(SettingsStore, "setValue").mockRejectedValue(new Error("no storage"));

        await vm.select("meadow");
        expect(vm.getSnapshot().selected).toBe("blue");
    });
});
