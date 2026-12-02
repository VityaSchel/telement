/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import {
    easeGradientStep,
    getAverageColor,
    getGradientPoints,
    GRADIENT_SIZE,
    paintGradient,
    parseHexColor,
} from "./gradient";
import { type ChatWallpaperColors } from "./presets";

const COLORS: ChatWallpaperColors = ["#ff0000", "#00ff00", "#0000ff", "#ffffff"];

function painted(colors: ChatWallpaperColors, phase: number): ImageData {
    const image = new ImageData(GRADIENT_SIZE, GRADIENT_SIZE);
    paintGradient(image, colors, phase);
    return image;
}

function pixel(image: ImageData, x: number, y: number): number[] {
    const offset = (Math.round(y * (image.height - 1)) * image.width + Math.round(x * (image.width - 1))) * 4;
    return Array.from(image.data.slice(offset, offset + 4));
}

describe("getGradientPoints", () => {
    it("puts the four colors on every other one of Telegram's places", () => {
        expect(getGradientPoints(0)).toEqual([
            [0.8, 0.9],
            [0.35, 0.75],
            [0.2, 0.1],
            [0.65, 0.25],
        ]);
    });

    it("moves each color on to the next place with each step", () => {
        expect(getGradientPoints(1)).toEqual([
            [0.6, 0.8],
            [0.25, 0.4],
            [0.4, 0.2],
            [0.75, 0.6],
        ]);
        expect(getGradientPoints(2)[0]).toEqual(getGradientPoints(0)[1]);
    });

    it("comes back to where it started after eight steps, and before the start", () => {
        expect(getGradientPoints(8)).toEqual(getGradientPoints(0));
        expect(getGradientPoints(-1)).toEqual(getGradientPoints(7));
    });

    it("puts a color part of the way to its next place between two steps", () => {
        const [[x, y]] = getGradientPoints(0.5);
        expect(x).toBeCloseTo(0.7);
        expect(y).toBeCloseTo(0.85);
    });
});

describe("paintGradient", () => {
    it("fills every pixel, opaque", () => {
        const image = painted(COLORS, 0);
        for (let offset = 3; offset < image.data.length; offset += 4) expect(image.data[offset]).toBe(255);
    });

    it("paints one color evenly where all four are the same", () => {
        const image = painted(["#336699", "#336699", "#336699", "#336699"], 3.4);
        expect(new Set(Array.from({ length: image.width * image.height }, (_, i) => image.data[i * 4 + 2]))).toEqual(
            new Set([0x99]),
        );
    });

    it("paints each color strongest near its place", () => {
        const image = painted(COLORS, 0);
        // The first color sits near the bottom end, the third near the top start
        const [red] = pixel(image, 0.85, 0.95);
        const [, , blue] = pixel(image, 0.15, 0.05);
        expect(red).toBeGreaterThan(150);
        expect(blue).toBeGreaterThan(150);
    });

    it("paints the same picture for the same phase, and another one a step on", () => {
        expect(painted(COLORS, 1).data).toEqual(painted(COLORS, 1).data);
        expect(painted(COLORS, 8).data).toEqual(painted(COLORS, 0).data);
        expect(painted(COLORS, 1).data).not.toEqual(painted(COLORS, 0).data);
    });
});

describe("colors", () => {
    it("reads #rrggbb colors", () => {
        expect(parseHexColor("#2481CC")).toEqual([0x24, 0x81, 0xcc]);
        expect(() => parseHexColor("blue")).toThrow();
    });

    it("averages the four colors", () => {
        expect(getAverageColor(["#000000", "#ffffff", "#000000", "#ffffff"])).toBe("#808080");
        expect(getAverageColor(["#d9e8f7", "#9fc3ea", "#c9def3", "#b4cbe9"])).toBe("#bdd5ef");
    });
});

describe("easeGradientStep", () => {
    it("starts at nothing and ends at the whole step, fast at first", () => {
        expect(easeGradientStep(0)).toBe(0);
        expect(easeGradientStep(1)).toBe(1);
        expect(easeGradientStep(0.5)).toBeGreaterThan(0.5);
        expect(easeGradientStep(2)).toBe(1);
        expect(easeGradientStep(-1)).toBe(0);
    });
});
