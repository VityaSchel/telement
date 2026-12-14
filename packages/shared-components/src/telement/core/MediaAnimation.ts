/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/**
 * How GIFs and animated stickers move, as in Telegram: they loop, they show their first frame and play while hovered
 * (their setting turned off), or they stay on their first frame (the system asks for reduced motion).
 */
export type MediaAnimation = "loop" | "hover" | "still";
