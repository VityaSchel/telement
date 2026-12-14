/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MediaAnimation } from "@element-hq/web-shared-components";

import SettingsStore from "../../settings/SettingsStore";
import { prefersReducedMotion, REDUCED_MOTION_QUERY } from "./prefersReducedMotion";

/** The setting that chooses whether GIFs ("Autoplay GIFs") or animated stickers ("Loop animated stickers") loop. */
export type AnimationSetting = "autoplayGifs" | "Stickers.loopAnimated";

/**
 * How GIFs or animated stickers move, in chats and in the drawer: they loop while their setting is on, else show their
 * first frame and play while hovered, as Telegram's power saving does. When the system asks for reduced motion they
 * stay on their first frame, hovered or not.
 */
export function animationMode(setting: AnimationSetting): MediaAnimation {
    if (prefersReducedMotion()) return "still";
    return SettingsStore.getValue(setting) ? "loop" : "hover";
}

/**
 * Calls `onChange` whenever {@link animationMode} may give another answer: the setting changed, or the system's
 * reduced motion preference. Returns a function that stops watching.
 */
export function watchAnimationMode(setting: AnimationSetting, onChange: () => void): () => void {
    const watcher = SettingsStore.watchSetting(setting, null, onChange);
    const query = window.matchMedia?.(REDUCED_MOTION_QUERY);
    query?.addEventListener("change", onChange);
    return () => {
        SettingsStore.unwatchSetting(watcher);
        query?.removeEventListener("change", onChange);
    };
}
