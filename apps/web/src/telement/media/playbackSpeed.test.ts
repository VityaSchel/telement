/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

import SettingsStore from "../../settings/SettingsStore";
import { SettingLevel } from "../../settings/SettingLevel";
import { getPlaybackSpeed, setPlaybackSpeed, watchPlaybackSpeed } from "./playbackSpeed";

describe("playbackSpeed", () => {
    afterEach(async () => {
        await SettingsStore.setValue("VoiceMessages.playbackSpeed", null, SettingLevel.DEVICE, 1);
    });

    it("plays at the messages' own speed until one is chosen", () => {
        expect(getPlaybackSpeed()).toBe(1);
    });

    it("reads a speed within the player's menu, 0.2× to 2.5× to a tenth, and anything else as 1×", async () => {
        for (const [stored, read] of [
            [0.25, 0.3],
            [1.3, 1.3],
            [0.1, 0.2],
            [5, 2.5],
            ["fast", 1],
        ] as const) {
            // A stored value that isn't a number, as another version could leave, reads as 1×
            await SettingsStore.setValue("VoiceMessages.playbackSpeed", null, SettingLevel.DEVICE, stored as number);
            expect(getPlaybackSpeed()).toBe(read);
        }
    });

    it("keeps the speed the player's menu sets on this device, within its range", async () => {
        await setPlaybackSpeed(1.7000000000000002);
        expect(SettingsStore.getValueAt(SettingLevel.DEVICE, "VoiceMessages.playbackSpeed")).toBe(1.7);
        await setPlaybackSpeed(9);
        expect(getPlaybackSpeed()).toBe(2.5);
    });

    it("remembers the speed on this device", async () => {
        await setPlaybackSpeed(1.5);
        expect(getPlaybackSpeed()).toBe(1.5);
        expect(JSON.parse(localStorage.getItem("mx_local_settings")!)["VoiceMessages.playbackSpeed"]).toBe(1.5);
    });

    it("tells its watchers each new speed until they stop watching", async () => {
        const callback = vi.fn();
        const stop = watchPlaybackSpeed(callback);

        await setPlaybackSpeed(2);
        await setPlaybackSpeed(0.5);
        stop();
        await setPlaybackSpeed(1.2);

        expect(callback.mock.calls).toEqual([[2], [0.5]]);
    });
});
