/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import {
    CHAT_WALLPAPER_PRESET_IDS,
    CHAT_WALLPAPER_PRESETS,
    type ChatWallpaperLook,
    getChatWallpaperPreset,
    isChatWallpaperPresetId,
} from "./presets";

function colorsOf(look: ChatWallpaperLook): readonly string[] {
    return look.mode === "ink" ? [look.ink] : look.colors;
}

describe("chat wallpaper presets", () => {
    it("offers six wallpapers, None last", () => {
        expect(CHAT_WALLPAPER_PRESET_IDS).toEqual(["blue", "meadow", "lavender", "peach", "pattern", "none"]);
        expect(getChatWallpaperPreset("none")).toBeUndefined();
    });

    it("has a light and a dark version of each wallpaper, with #rrggbb colors and a strength between 0 and 1", () => {
        for (const id of CHAT_WALLPAPER_PRESET_IDS.filter((preset) => preset !== "none")) {
            const preset = getChatWallpaperPreset(id)!;
            expect(preset.id).toBe(id);
            for (const look of [preset.light, preset.dark]) {
                for (const color of colorsOf(look)) expect(color).toMatch(/^#[0-9a-f]{6}$/);
                expect(look.strength).toBeGreaterThan(0);
                expect(look.strength).toBeLessThanOrEqual(1);
            }
        }
    });

    it("blends the pattern into the gradient in light themes and cuts it out of the page in dark ones", () => {
        expect(CHAT_WALLPAPER_PRESETS.blue.light).toEqual({
            mode: "blend",
            colors: ["#d9e8f7", "#9fc3ea", "#c9def3", "#b4cbe9"],
            strength: 0.5,
        });
        expect(CHAT_WALLPAPER_PRESETS.blue.dark).toEqual({
            mode: "cutout",
            colors: ["#1c3a5c", "#2b5784", "#12263d", "#3d6a97"],
            fill: "var(--cpd-color-bg-canvas-default)",
            strength: 0.7,
        });
    });

    it("draws Meadow in Telegram's colors, and its dark version on black", () => {
        expect(CHAT_WALLPAPER_PRESETS.meadow.light).toMatchObject({
            colors: ["#dbddbb", "#6ba587", "#d5d88d", "#88b884"],
        });
        expect(CHAT_WALLPAPER_PRESETS.meadow.dark).toMatchObject({ mode: "cutout", fill: "#000000", strength: 0.5 });
    });

    it("draws Pattern only on the page's color, so the timeline keeps its plain look on it", () => {
        expect(CHAT_WALLPAPER_PRESETS.pattern).toMatchObject({
            kind: "pattern",
            light: { mode: "ink", ink: "#000000" },
            dark: { mode: "ink", ink: "#ffffff" },
        });
        for (const id of ["blue", "meadow", "lavender", "peach"] as const) {
            expect(CHAT_WALLPAPER_PRESETS[id].kind).toBe("gradient");
        }
    });

    it("tells the names of wallpapers from other values", () => {
        expect(isChatWallpaperPresetId("peach")).toBe(true);
        expect(isChatWallpaperPresetId("none")).toBe(true);
        expect(isChatWallpaperPresetId("green")).toBe(false);
        expect(isChatWallpaperPresetId(undefined)).toBe(false);
    });
});
