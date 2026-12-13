/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * How fast voice and video messages play on this device, as the player's speed menu sets it: one speed for all of them,
 * which the device remembers.
 */

import SettingsStore from "../../settings/SettingsStore";
import { SettingLevel } from "../../settings/SettingLevel";

/** The slowest and fastest speeds of the player's menu, as Telegram's slider goes, in steps of 0.1. */
export const PLAYBACK_SPEED_RANGE = { min: 0.2, max: 2.5 } as const;

/** A speed within the player's menu, to its step. */
function toMenuSpeed(speed: number): number {
    return Math.round(Math.min(PLAYBACK_SPEED_RANGE.max, Math.max(PLAYBACK_SPEED_RANGE.min, speed)) * 10) / 10;
}

/** How fast voice and video messages play on this device, as a multiple of their own speed. */
export function getPlaybackSpeed(): number {
    const speed = SettingsStore.getValue("VoiceMessages.playbackSpeed");
    return typeof speed === "number" && Number.isFinite(speed) ? toMenuSpeed(speed) : 1;
}

/** Plays voice and video messages on this device at this speed, as the player's menu sets it. */
export function setPlaybackSpeed(speed: number): Promise<void> {
    return SettingsStore.setValue("VoiceMessages.playbackSpeed", null, SettingLevel.DEVICE, toMenuSpeed(speed));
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
