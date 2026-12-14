/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/**
 * An image's size scaled by `scale`, in whole pixels and at least 1 on each side.
 */
export function scaleSize(width: number, height: number, scale: number): { width: number; height: number } {
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * An image's size fitted within `side` on its longest side, never larger than it is.
 */
export function fitWithin(width: number, height: number, side: number): { width: number; height: number } {
    return scaleSize(width, height, Math.min(1, side / Math.max(width, height)));
}
