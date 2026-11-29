/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { MAX_ANIMATED_BYTES, prepareStickerImage, sniffStickerType, StickerImageError } from "./prepareStickerImage";

const imagesDir = fileURLToPath(import.meta.resolve("../../../test/unit-tests/images"));
const fixture = (name: string, type = ""): Blob =>
    new Blob([fs.readFileSync(path.resolve(imagesDir, name)).slice()], { type });

const problem = (reason: StickerImageError): object => expect.objectContaining({ reason });

describe("sniffStickerType", () => {
    it.each([
        ["static-logo.png", "image/png"],
        ["animated-logo.apng", "image/png"],
        ["static-logo.gif", "image/gif"],
        ["animated-logo.gif", "image/gif"],
        ["static-logo.webp", "image/webp"],
        ["animated-logo.webp", "image/webp"],
    ])("reads %s as %s, whatever its file claims", async (name, type) => {
        await expect(sniffStickerType(fixture(name, "application/octet-stream"))).resolves.toBe(type);
    });

    it("reads no type from a JPEG or from text", async () => {
        await expect(sniffStickerType(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])]))).resolves.toBeUndefined();
        await expect(sniffStickerType(new Blob(["GIF"]))).resolves.toBeUndefined();
    });
});

describe("prepareStickerImage", () => {
    it("takes only PNG, GIF and WebP images", async () => {
        const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])], { type: "image/png" });

        await expect(prepareStickerImage(jpeg)).rejects.toEqual(problem(StickerImageError.UnsupportedType));
    });

    it("refuses an animated image above 1 MB before decoding it", async () => {
        const gif = fixture("animated-logo.gif");
        const padded = new Blob([gif, new Uint8Array(MAX_ANIMATED_BYTES)], { type: "image/gif" });

        await expect(prepareStickerImage(padded)).rejects.toEqual(problem(StickerImageError.TooLarge));
    });

    it("tells when the browser can't read the image", async () => {
        // happy-dom decodes no images
        await expect(prepareStickerImage(fixture("static-logo.png"))).rejects.toEqual(
            problem(StickerImageError.Undecodable),
        );
    });
});
