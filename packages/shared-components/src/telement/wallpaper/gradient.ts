/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { ChatWallpaperColors } from "./presets";

/** A point in a wallpaper, from its top start corner, as fractions of its width and height. */
export type GradientPoint = readonly [x: number, y: number];

/** An RGB color, each channel from 0 to 255. */
type Rgb = readonly [number, number, number];

/**
 * Telegram's eight places for a gradient's colors, around the middle of the wallpaper. The four colors sit on every other
 * one, and each step of the gradient moves every color on to the next place.
 */
const PLACES: readonly GradientPoint[] = [
    [0.8, 0.9],
    [0.6, 0.8],
    [0.35, 0.75],
    [0.25, 0.4],
    [0.2, 0.1],
    [0.4, 0.2],
    [0.65, 0.25],
    [0.75, 0.6],
];

/** How far a color reaches, as a fraction of the wallpaper's size; its weight falls to nothing there. */
const REACH = 0.92;

/** How much the blend swirls around the middle, more towards the edges. */
const SWIRL = 0.35;
const SWIRL_ANGLE = 0.8 * 8;

/** How long one step of the gradient takes. */
export const GRADIENT_STEP_DURATION_MS = 500;

/** How many pixels wide and tall the gradient is painted; the browser smooths it when it scales it up. */
export const GRADIENT_SIZE = 64;

function lerp(from: number, to: number, amount: number): number {
    return from + (to - from) * amount;
}

/**
 * Where the four colors are at a phase of the gradient: a whole phase is a step, with each color on its place, and a
 * phase between two steps puts each color that far along the way from its place to the next one.
 */
export function getGradientPoints(phase: number): GradientPoint[] {
    const step = Math.floor(phase);
    const along = phase - step;
    return [0, 1, 2, 3].map((color) => {
        const place = (((step + color * 2) % PLACES.length) + PLACES.length) % PLACES.length;
        const [fromX, fromY] = PLACES[place];
        const [toX, toY] = PLACES[(place + 1) % PLACES.length];
        return [lerp(fromX, toX, along), lerp(fromY, toY, along)];
    });
}

/** Reads a `#rrggbb` color. */
export function parseHexColor(color: string): Rgb {
    const value = /^#([0-9a-f]{6})$/i.exec(color);
    if (!value) throw new Error(`Not a #rrggbb color: ${color}`);
    const number = Number.parseInt(value[1], 16);
    return [(number >> 16) & 0xff, (number >> 8) & 0xff, number & 0xff];
}

/** The average of the four colors, shown behind a light version until its gradient is painted. */
export function getAverageColor(colors: ChatWallpaperColors): string {
    const rgb = colors.map(parseHexColor);
    const channels = [0, 1, 2].map((channel) => Math.round(rgb.reduce((sum, color) => sum + color[channel], 0) / 4));
    return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Paints the four-color gradient at a phase into an image, as Telegram blends it: each pixel takes every color weighted
 * by the cube of how far within reach of the pixel the color is, after the pixel is swirled around the middle.
 */
export function paintGradient(image: ImageData, colors: ChatWallpaperColors, phase: number): void {
    const { data, width, height } = image;
    const rgb = colors.map(parseHexColor);
    const points = getGradientPoints(phase);

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const centeredX = x / width - 0.5;
            const centeredY = y / height - 0.5;
            const angle = (SWIRL * Math.hypot(centeredX, centeredY)) ** 2 * SWIRL_ANGLE;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            const swirledX = Math.min(1, Math.max(0, centeredX * cos - centeredY * sin + 0.5));
            const swirledY = Math.min(1, Math.max(0, centeredX * sin + centeredY * cos + 0.5));

            let red = 0;
            let green = 0;
            let blue = 0;
            let total = 0;
            for (let color = 0; color < 4; color++) {
                const [pointX, pointY] = points[color];
                const weight = Math.max(0, REACH - Math.hypot(swirledX - pointX, swirledY - pointY)) ** 3;
                red += rgb[color][0] * weight;
                green += rgb[color][1] * weight;
                blue += rgb[color][2] * weight;
                total += weight;
            }

            const offset = (y * width + x) * 4;
            data[offset] = red / total;
            data[offset + 1] = green / total;
            data[offset + 2] = blue / total;
            data[offset + 3] = 255;
        }
    }
}

/** How far a step of the gradient has moved after a fraction of its time: fast at first, then settling. */
export function easeGradientStep(time: number): number {
    return 1 - (1 - Math.min(1, Math.max(0, time))) ** 3;
}
