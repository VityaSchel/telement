/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** The chat wallpapers that can be chosen, in the order the picker shows them. "none" draws no wallpaper. */
export const CHAT_WALLPAPER_PRESET_IDS = ["blue", "meadow", "lavender", "peach", "pattern", "none"] as const;

/** A chat wallpaper that can be chosen. */
export type ChatWallpaperPresetId = (typeof CHAT_WALLPAPER_PRESET_IDS)[number];

/** The four colors of a gradient, as `#rrggbb`, each at one of its points. */
export type ChatWallpaperColors = readonly [string, string, string, string];

/**
 * How a wallpaper is drawn in one color scheme.
 *
 * - `blend`: the gradient, with the pattern in black blended into it (soft light) at `strength`, as Telegram draws its
 *   wallpapers in day themes.
 * - `cutout`: `fill` with the pattern cut out of it, so that the doodles show the gradient dimmed to `strength`, as
 *   Telegram draws them in night themes.
 * - `ink`: the page's own color with the pattern drawn over it in `ink` at `strength`.
 */
export type ChatWallpaperLook =
    | { mode: "blend"; colors: ChatWallpaperColors; strength: number }
    | { mode: "cutout"; colors: ChatWallpaperColors; fill: string; strength: number }
    | { mode: "ink"; ink: string; strength: number };

/** A chat wallpaper, with its light and dark versions. */
export interface ChatWallpaperPreset {
    id: Exclude<ChatWallpaperPresetId, "none">;
    /**
     * Whether the wallpaper is a colored one, on which the timeline draws its dates and informational rows on pills and,
     * in light themes, other people's bubbles in white, or only the pattern on the page's color, which keeps them as
     * they are on the plain page.
     */
    kind: "gradient" | "pattern";
    light: ChatWallpaperLook;
    dark: ChatWallpaperLook;
}

/** The page's own color, which the dark versions cut the doodles out of so that the timeline joins its header. */
const CANVAS = "var(--cpd-color-bg-canvas-default)";

/** How much of the gradient the doodles of a dark version show, and how strongly the pattern marks a light one. */
const DARK_STRENGTH = 0.7;
const LIGHT_STRENGTH = 0.5;

/**
 * The wallpapers. Blue is near the light steps of Telement's accent; Meadow is Telegram's own default, with Telegram Web
 * A's dark version of it on black; Lavender and Peach are the same lightness in other hues.
 */
export const CHAT_WALLPAPER_PRESETS: Record<ChatWallpaperPreset["id"], ChatWallpaperPreset> = {
    blue: {
        id: "blue",
        kind: "gradient",
        light: { mode: "blend", colors: ["#d9e8f7", "#9fc3ea", "#c9def3", "#b4cbe9"], strength: LIGHT_STRENGTH },
        dark: {
            mode: "cutout",
            colors: ["#1c3a5c", "#2b5784", "#12263d", "#3d6a97"],
            fill: CANVAS,
            strength: DARK_STRENGTH,
        },
    },
    meadow: {
        id: "meadow",
        kind: "gradient",
        light: { mode: "blend", colors: ["#dbddbb", "#6ba587", "#d5d88d", "#88b884"], strength: LIGHT_STRENGTH },
        dark: { mode: "cutout", colors: ["#4f5bd5", "#962fbf", "#dd6cb9", "#fec496"], fill: "#000000", strength: 0.5 },
    },
    lavender: {
        id: "lavender",
        kind: "gradient",
        light: { mode: "blend", colors: ["#e6def6", "#c4b3ec", "#ddd2f3", "#b9a6e8"], strength: LIGHT_STRENGTH },
        dark: {
            mode: "cutout",
            colors: ["#3a2d5c", "#5a4390", "#241b3d", "#6d58a8"],
            fill: CANVAS,
            strength: DARK_STRENGTH,
        },
    },
    peach: {
        id: "peach",
        kind: "gradient",
        light: { mode: "blend", colors: ["#fbe3d0", "#f2bc9b", "#f8d8c3", "#eeaa86"], strength: LIGHT_STRENGTH },
        dark: {
            mode: "cutout",
            colors: ["#5c3a2d", "#8f5a43", "#3d241b", "#a86d58"],
            fill: CANVAS,
            strength: DARK_STRENGTH,
        },
    },
    pattern: {
        id: "pattern",
        kind: "pattern",
        light: { mode: "ink", ink: "#000000", strength: 0.07 },
        dark: { mode: "ink", ink: "#ffffff", strength: 0.05 },
    },
};

/** Whether a value, such as one read from settings, names a chat wallpaper. */
export function isChatWallpaperPresetId(value: unknown): value is ChatWallpaperPresetId {
    return (CHAT_WALLPAPER_PRESET_IDS as readonly unknown[]).includes(value);
}

/** The wallpaper a preset draws, or nothing for "none". */
export function getChatWallpaperPreset(id: ChatWallpaperPresetId): ChatWallpaperPreset | undefined {
    return id === "none" ? undefined : CHAT_WALLPAPER_PRESETS[id];
}
