/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Room, TypedEventEmitter } from "matrix-js-sdk/src/matrix";

import SettingsStore from "../../../settings/SettingsStore";
import { SETTINGS } from "../../../settings/Settings";
import { SettingLevel } from "../../../settings/SettingLevel";
import { Layout } from "../../../settings/enums/Layout";
import { CHAT_WALLPAPER_PATTERN_URL } from "../../../telement/wallpaper/patternUrl";
import { ChatWallpaperViewModel } from "./ChatWallpaperViewModel";

describe("ChatWallpaperViewModel", () => {
    const roomId = "!room:server.org";
    let room: TypedEventEmitter<string, Record<string, (...args: unknown[]) => void>> & Room;
    let vm: ChatWallpaperViewModel | undefined;

    function create(threadId?: string): ChatWallpaperViewModel {
        vm = new ChatWallpaperViewModel({ room, threadId });
        return vm;
    }

    beforeEach(async () => {
        room = Object.assign(new TypedEventEmitter(), { roomId }) as unknown as typeof room;
        await SettingsStore.setValue("layout", null, SettingLevel.DEVICE, Layout.Bubble);
        await SettingsStore.setValue("ChatWallpaper.preset", null, SettingLevel.DEVICE, "blue");
    });

    afterEach(async () => {
        vm?.dispose();
        vm = undefined;
        await SettingsStore.setValue("ChatWallpaper.preset", null, SettingLevel.DEVICE, null);
        await SettingsStore.setValue("layout", null, SettingLevel.DEVICE, null);
    });

    it("has no wallpaper until one is chosen, and keeps the choice on this device", async () => {
        await SettingsStore.setValue("ChatWallpaper.preset", null, SettingLevel.DEVICE, null);
        expect(SettingsStore.getValue("ChatWallpaper.preset")).toBe("none");
        expect(SETTINGS["ChatWallpaper.preset"].supportedLevels).toEqual([SettingLevel.DEVICE]);
        expect(create().getSnapshot()).toEqual({ preset: "none", step: 0, patternUrl: CHAT_WALLPAPER_PATTERN_URL });
    });

    it("shows the chosen wallpaper and follows the setting", async () => {
        expect(create().getSnapshot().preset).toBe("blue");

        await SettingsStore.setValue("ChatWallpaper.preset", null, SettingLevel.DEVICE, "meadow");
        expect(vm!.getSnapshot().preset).toBe("meadow");
    });

    it("draws no wallpaper in the modern and IRC layouts, which have no bubbles to keep messages readable on it", async () => {
        create();
        await SettingsStore.setValue("layout", null, SettingLevel.DEVICE, Layout.Group);
        expect(vm!.getSnapshot().preset).toBe("none");

        await SettingsStore.setValue("layout", null, SettingLevel.DEVICE, Layout.IRC);
        expect(vm!.getSnapshot().preset).toBe("none");

        await SettingsStore.setValue("layout", null, SettingLevel.DEVICE, Layout.Bubble);
        expect(vm!.getSnapshot().preset).toBe("blue");
    });

    it("draws no wallpaper for a value that names none, such as one of a later version", async () => {
        await SettingsStore.setValue("ChatWallpaper.preset", null, SettingLevel.DEVICE, "aurora" as "blue");
        expect(create().getSnapshot().preset).toBe("none");
    });
});
