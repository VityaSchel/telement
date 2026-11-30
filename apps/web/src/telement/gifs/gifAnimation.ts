/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { GifAnimation } from "@element-hq/web-shared-components";

import SettingsStore from "../../settings/SettingsStore";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/**
 * How GIFs move in the GIFs tab, as in chats: they play while "Autoplay GIFs" is on, else show their first frame and
 * play while hovered. When the system asks for reduced motion they stay on their first frame, hovered or not.
 */
export function gifAnimation(): GifAnimation {
    if (window.matchMedia?.(REDUCED_MOTION).matches) return "still";
    return SettingsStore.getValue("autoplayGifs") ? "loop" : "hover";
}

/**
 * Calls `onChange` whenever {@link gifAnimation} may give another answer: the setting changed, or the system's reduced
 * motion preference. Returns a function that stops watching.
 */
export function watchGifAnimation(onChange: () => void): () => void {
    const watcher = SettingsStore.watchSetting("autoplayGifs", null, onChange);
    const query = window.matchMedia?.(REDUCED_MOTION);
    query?.addEventListener("change", onChange);
    return () => {
        SettingsStore.unwatchSetting(watcher);
        query?.removeEventListener("change", onChange);
    };
}
