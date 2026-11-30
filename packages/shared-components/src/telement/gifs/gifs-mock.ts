/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { GifPickerGif, GifPickerTab } from "./GifPickerView";

/** Scenes standing in for GIFs in stories and tests: a backdrop and what is on it. */
const SCENES: ReadonlyArray<[string, string, string]> = [
    ["#8fb573", "#5e8a4a", "🐕"],
    ["#e9edf1", "#cfd6dd", "🦜"],
    ["#3d3f45", "#1f2024", "🎩"],
    ["#f4e3c8", "#e2c49a", "🌸"],
    ["#3f86c6", "#2b5f8f", "🐿️"],
    ["#4d6b3a", "#2f4423", "🐒"],
    ["#d8d2c4", "#b4ab98", "🐈"],
    ["#5b3a52", "#3a2235", "🦚"],
    ["#e6d7c0", "#c9b392", "💃"],
    ["#0d1a2b", "#1d3b63", "🌍"],
    ["#c7c7c7", "#9b9b9b", "🎭"],
    ["#a5b46a", "#6f7d3c", "🐎"],
];

/** A still picture of one of the scenes, as an SVG wide or tall as asked. */
export function gifImage(scene: number, width = 200, height = 200): string {
    const [light, dark, emoji] = SCENES[scene % SCENES.length];
    const size = Math.min(width, height) * 0.62;
    const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">` +
        `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">` +
        `<stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient></defs>` +
        `<rect width="${width}" height="${height}" fill="url(#g)"/>` +
        `<text x="${width / 2}" y="${height / 2 + size * 0.36}" font-size="${size}" text-anchor="middle">${emoji}</text>` +
        `</svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** GIFs drawing the scenes in turn, landscape, square and portrait, each its own ID. */
export function mockGifs(count: number, first = 0): GifPickerGif[] {
    const shapes: ReadonlyArray<[number, number]> = [
        [356, 200],
        [200, 200],
        [150, 200],
    ];
    return Array.from({ length: count }, (_, index) => {
        const scene = first + index;
        const [width, height] = shapes[scene % shapes.length];
        return { id: `${scene}-gif`, src: gifImage(scene, width, height), label: `GIF ${scene + 1}` };
    });
}

/** Telegram's strip as the GIFs tab builds it: the user's GIFs, Trending, then emoji searching GIPHY for a word. */
export const MOCK_GIF_TABS: GifPickerTab[] = [
    { id: "saved", kind: "saved", label: "Your GIFs" },
    { id: "trending", kind: "trending", label: "Trending" },
    { id: "emoji:laugh", kind: "emoji", label: "laugh", emoji: "😂" },
    { id: "emoji:love", kind: "emoji", label: "love", emoji: "😍" },
    { id: "emoji:thumbs up", kind: "emoji", label: "thumbs up", emoji: "👍" },
    { id: "emoji:cry", kind: "emoji", label: "cry", emoji: "😭" },
    { id: "emoji:party", kind: "emoji", label: "party", emoji: "🥳" },
    { id: "emoji:fire", kind: "emoji", label: "fire", emoji: "🔥" },
    { id: "emoji:wow", kind: "emoji", label: "wow", emoji: "😮" },
    { id: "emoji:thank you", kind: "emoji", label: "thank you", emoji: "🙏" },
];
