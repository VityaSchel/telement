/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { fitWithin, stickerDisplaySize, stickerFileSize, stickerTimelineSize } from "./stickerSize";

describe("stickerDisplaySize", () => {
    it.each([
        [512, 512, { w: 256, h: 256 }],
        [512, 300, { w: 256, h: 150 }],
        [300, 512, { w: 150, h: 256 }],
        [128, 64, { w: 64, h: 32 }],
        [1024, 512, { w: 256, h: 128 }],
        [600, 400, { w: 256, h: 171 }],
        [1, 1, { w: 1, h: 1 }],
    ])("shows a %d×%d image at half its size, 256 at most", (width, height, size) => {
        expect(stickerDisplaySize(width, height)).toEqual(size);
    });
});

describe("stickerFileSize", () => {
    it.each([
        [100, 50, { width: 512, height: 256 }],
        [1000, 800, { width: 512, height: 410 }],
        [300, 900, { width: 171, height: 512 }],
        [512, 512, { width: 512, height: 512 }],
        [5000, 1, { width: 512, height: 1 }],
    ])("scales a still %d×%d image to 512 on its longest side", (width, height, size) => {
        expect(stickerFileSize(width, height)).toEqual(size);
    });
});

describe("fitWithin", () => {
    it("shrinks an image to fit, and never enlarges one", () => {
        expect(fitWithin(512, 256, 256)).toEqual({ width: 256, height: 128 });
        expect(fitWithin(100, 50, 256)).toEqual({ width: 100, height: 50 });
    });
});

describe("stickerTimelineSize", () => {
    it.each([
        [256, 256, { w: 208, h: 208 }],
        [64, 64, { w: 208, h: 208 }],
        [324, 162, { w: 208, h: 104 }],
        [150, 256, { w: 122, h: 208 }],
        [1000, 50, { w: 208, h: 40 }],
        [0, 0, { w: 40, h: 40 }],
    ])("fits a %d×%d sticker in Telegram's 208px box, 40px at least", (width, height, size) => {
        expect(stickerTimelineSize(width, height)).toEqual(size);
    });
});
