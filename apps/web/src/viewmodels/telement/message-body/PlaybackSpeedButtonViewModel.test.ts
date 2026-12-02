/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

import SettingsStore from "../../../settings/SettingsStore";
import { SettingLevel } from "../../../settings/SettingLevel";
import { PlaybackSpeedButtonViewModel } from "./PlaybackSpeedButtonViewModel";

describe("PlaybackSpeedButtonViewModel", () => {
    afterEach(async () => {
        await SettingsStore.setValue("VoiceMessages.playbackSpeed", null, SettingLevel.DEVICE, 1);
    });

    it("shows the speed this device plays voice and video messages at", async () => {
        await SettingsStore.setValue("VoiceMessages.playbackSpeed", null, SettingLevel.DEVICE, 2);

        const vm = new PlaybackSpeedButtonViewModel();

        expect(vm.getSnapshot()).toEqual({ speed: 2 });
        vm.dispose();
    });

    it("moves to the next speed on a click, which every pill shows", async () => {
        const clicked = new PlaybackSpeedButtonViewModel();
        const other = new PlaybackSpeedButtonViewModel();
        const listener = vi.fn();
        other.subscribe(listener);

        clicked.onClick();

        await vi.waitFor(() => expect(other.getSnapshot()).toEqual({ speed: 1.5 }));
        expect(clicked.getSnapshot()).toEqual({ speed: 1.5 });
        expect(listener).toHaveBeenCalled();
        clicked.dispose();
        other.dispose();
    });

    it("stops following the speed once disposed", async () => {
        const vm = new PlaybackSpeedButtonViewModel();
        vm.dispose();

        await SettingsStore.setValue("VoiceMessages.playbackSpeed", null, SettingLevel.DEVICE, 3);

        expect(vm.getSnapshot()).toEqual({ speed: 1 });
    });
});
