/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * How fast voice and video messages play on this device, as Telegram's pill beside their length sets it: one speed
 * for all of them, which a click on any pill moves to the next one and the device remembers.
 */

import SettingsStore from "../../settings/SettingsStore";
import { SettingLevel } from "../../settings/SettingLevel";

/** The speeds the pill goes through, in order, as on Telegram's phones. */
export const PLAYBACK_SPEEDS: readonly number[] = [1, 1.5, 2, 3];

/** How fast voice and video messages play on this device, as a multiple of their own speed. */
export function getPlaybackSpeed(): number {
    const speed = SettingsStore.getValue("VoiceMessages.playbackSpeed");
    return PLAYBACK_SPEEDS.includes(speed) ? speed : 1;
}

/** The speed after this one: 1×, 1.5×, 2×, 3× and back to 1×. */
export function nextPlaybackSpeed(speed: number): number {
    return PLAYBACK_SPEEDS[(PLAYBACK_SPEEDS.indexOf(speed) + 1) % PLAYBACK_SPEEDS.length];
}

/** Moves voice and video messages on this device to the next speed. */
export function cyclePlaybackSpeed(): Promise<void> {
    return SettingsStore.setValue(
        "VoiceMessages.playbackSpeed",
        null,
        SettingLevel.DEVICE,
        nextPlaybackSpeed(getPlaybackSpeed()),
    );
}

/**
 * Calls back with the speed whenever it changes.
 * @returns a function that stops it.
 */
export function watchPlaybackSpeed(callback: (speed: number) => void): () => void {
    const watcherRef = SettingsStore.watchSetting("VoiceMessages.playbackSpeed", null, () =>
        callback(getPlaybackSpeed()),
    );
    return () => SettingsStore.unwatchSetting(watcherRef);
}
