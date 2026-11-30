/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { StickerAnimation } from "@element-hq/web-shared-components";
import type { ImageInfo } from "matrix-js-sdk/src/types";

import SettingsStore from "../../settings/SettingsStore";
import { mayBeAnimated } from "../../utils/Image";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/**
 * How animated stickers move, in chats and in the picker: they loop while the "Loop animated stickers" setting is on,
 * else show their first frame and play while hovered, as Telegram's power saving does. When the system asks for
 * reduced motion they stay on their first frame, hovered or not.
 */
export function stickerAnimation(): StickerAnimation {
    if (window.matchMedia?.(REDUCED_MOTION).matches) return "still";
    return SettingsStore.getValue("Stickers.loopAnimated") ? "loop" : "hover";
}

/**
 * Calls `onChange` whenever {@link stickerAnimation} may give another answer: the setting changed, or the system's
 * reduced motion preference. Returns a function that stops watching.
 */
export function watchStickerAnimation(onChange: () => void): () => void {
    const watcher = SettingsStore.watchSetting("Stickers.loopAnimated", null, onChange);
    const query = window.matchMedia?.(REDUCED_MOTION);
    query?.addEventListener("change", onChange);
    return () => {
        SettingsStore.unwatchSetting(watcher);
        query?.removeEventListener("change", onChange);
    };
}

/**
 * Whether a sticker may move: as its info says (Telement writes both the stable flag and MSC4230's), else by its type.
 */
export function isAnimatedSticker(info: ImageInfo): boolean {
    return info.is_animated ?? info["org.matrix.msc4230.is_animated"] ?? mayBeAnimated(info.mimetype);
}
