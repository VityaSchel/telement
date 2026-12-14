/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** The media query of the system's reduced motion preference. */
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** Whether the system asks for reduced motion. */
export function prefersReducedMotion(): boolean {
    return window.matchMedia?.(REDUCED_MOTION_QUERY).matches ?? false;
}
