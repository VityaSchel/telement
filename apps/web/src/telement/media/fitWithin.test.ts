/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { fitWithin, scaleSize } from "./fitWithin";

describe("fitWithin", () => {
    it("shrinks an image to fit, keeping its shape, and never enlarges one", () => {
        expect(fitWithin(512, 256, 256)).toEqual({ width: 256, height: 128 });
        expect(fitWithin(100, 50, 256)).toEqual({ width: 100, height: 50 });
        expect(fitWithin(64, 48, 480)).toEqual({ width: 64, height: 48 });
        expect(fitWithin(1280, 720, 480)).toEqual({ width: 480, height: 270 });
        expect(fitWithin(100, 2000, 480)).toEqual({ width: 24, height: 480 });
    });

    it("keeps at least a pixel on each side", () => {
        expect(fitWithin(5000, 1, 512)).toEqual({ width: 512, height: 1 });
        expect(scaleSize(10, 1, 0.01)).toEqual({ width: 1, height: 1 });
    });
});
