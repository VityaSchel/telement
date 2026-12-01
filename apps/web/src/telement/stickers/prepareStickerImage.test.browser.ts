/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { blobIsAnimated } from "../../utils/Image";
import { preparePackIcon, prepareStickerImage, StickerImageError } from "./prepareStickerImage";

async function fixture(name: string): Promise<Blob> {
    const response = await fetch(new URL(`../../../test/unit-tests/images/${name}`, import.meta.url));
    return response.blob();
}

/** A still image of this size, drawn in the browser. */
async function drawn(width: number, height: number, type: string): Promise<Blob> {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#2481cc";
    context.fillRect(0, 0, width, height);
    return canvas.convertToBlob({ type });
}

/**
 * A two-frame GIF of 1×1 frames on a logical screen of this size, which is the size browsers decode it at.
 */
function animatedGif(width: number, height: number): Blob {
    const frame = [
        0x21, 0xf9, 0x04, 0x00, 0x0a, 0x00, 0x00, 0x00, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0x02, 0x02, 0x44, 0x01, 0x00,
    ];
    // "GIF89a", the logical screen with a two-colour table, then the frames and the trailer
    const bytes = [
        0x47,
        0x49,
        0x46,
        0x38,
        0x39,
        0x61,
        width & 0xff,
        width >> 8,
        height & 0xff,
        height >> 8,
        0x80,
        0x00,
        0x00,
        0x00,
        0x00,
        0x00,
        0xff,
        0xff,
        0xff,
        ...frame,
        ...frame,
        0x3b,
    ];
    return new Blob([new Uint8Array(bytes)], { type: "image/gif" });
}

async function sizeOf(blob: Blob): Promise<[number, number]> {
    const image = await createImageBitmap(blob);
    const size: [number, number] = [image.width, image.height];
    image.close();
    return size;
}

describe("prepareStickerImage", () => {
    it.each([
        [100, 50, [512, 256]],
        [1000, 800, [512, 410]],
        [300, 900, [171, 512]],
    ])("scales a still %d×%d PNG to 512 on its longest side, as WebP", async (width, height, size) => {
        const prepared = await prepareStickerImage(await drawn(width, height, "image/png"));

        expect(prepared).toMatchObject({ width: size[0], height: size[1], animated: false, large: false });
        expect(prepared.still).toBeUndefined();
        expect(prepared.file.type).toBe("image/webp");
        await expect(sizeOf(prepared.file)).resolves.toEqual(size);
    });

    it("keeps a still WebP that is already 512 on its longest side", async () => {
        const webp = await drawn(512, 300, "image/webp");

        const prepared = await prepareStickerImage(webp);

        expect(prepared.file).toBe(webp);
        expect(prepared).toMatchObject({ width: 512, height: 300, animated: false });
    });

    it.each([
        [100, 50, [100, 50]],
        [1000, 800, [512, 410]],
    ])(
        "without upscaling, keeps a still %d×%d PNG below 512 at its size, as WebP, and scales a larger one down",
        async (width, height, size) => {
            const prepared = await prepareStickerImage(await drawn(width, height, "image/png"), { upscale: false });

            expect(prepared).toMatchObject({ width: size[0], height: size[1], animated: false });
            expect(prepared.file.type).toBe("image/webp");
            await expect(sizeOf(prepared.file)).resolves.toEqual(size);
        },
    );

    it("without upscaling, keeps a still WebP below 512 as it is", async () => {
        const webp = await drawn(100, 100, "image/webp");

        const prepared = await prepareStickerImage(webp, { upscale: false });

        expect(prepared.file).toBe(webp);
        expect(prepared).toMatchObject({ width: 100, height: 100, animated: false });
    });

    it("re-encodes a still GIF", async () => {
        const prepared = await prepareStickerImage(await fixture("static-logo.gif"));

        expect(prepared.animated).toBe(false);
        expect(prepared.file.type).toBe("image/webp");
        expect(Math.max(prepared.width, prepared.height)).toBe(512);
    });

    it.each([
        ["animated-logo.gif", "image/gif"],
        ["animated-logo.webp", "image/webp"],
        ["animated-logo.apng", "image/png"],
    ])("keeps the animated %s as it is, with its first frame as a still", async (name, type) => {
        const original = await fixture(name);

        const prepared = await prepareStickerImage(original);

        expect(prepared.animated).toBe(true);
        expect(prepared.file.type).toBe(type);
        expect(prepared.file.size).toBe(original.size);
        await expect(blobIsAnimated(prepared.file)).resolves.toBe(true);
        await expect(sizeOf(prepared.file)).resolves.toEqual([prepared.width, prepared.height]);

        const still = prepared.still!;
        expect(still.file.type).toBe("image/webp");
        expect(Math.max(still.width, still.height)).toBeLessThanOrEqual(256);
        await expect(sizeOf(still.file)).resolves.toEqual([still.width, still.height]);
        await expect(blobIsAnimated(still.file)).resolves.toBe(false);
    });

    it("takes an animated image up to 1024 on its longest side, and refuses a bigger one", async () => {
        await expect(prepareStickerImage(animatedGif(1024, 600))).resolves.toMatchObject({
            width: 1024,
            height: 600,
            animated: true,
            still: { width: 256, height: 150 },
        });
        await expect(prepareStickerImage(animatedGif(1025, 600))).rejects.toMatchObject({
            reason: StickerImageError.TooBig,
        });
    });

    it("tells when an image can't be read", async () => {
        const broken = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])], {
            type: "image/png",
        });

        await expect(prepareStickerImage(broken)).rejects.toMatchObject({ reason: StickerImageError.Undecodable });
    });
});

describe("preparePackIcon", () => {
    it("makes a pack's icon no larger than 128 on its longest side, as WebP", async () => {
        const icon = await preparePackIcon(await drawn(600, 300, "image/png"));

        expect(icon.type).toBe("image/webp");
        await expect(sizeOf(icon)).resolves.toEqual([128, 64]);
        await expect(sizeOf(await preparePackIcon(await drawn(64, 64, "image/png")))).resolves.toEqual([64, 64]);
    });

    it("takes an animated image's first frame", async () => {
        const icon = await preparePackIcon(await fixture("animated-logo.gif"));

        await expect(blobIsAnimated(icon)).resolves.toBe(false);
    });

    it("refuses what isn't a PNG, WebP or GIF image", async () => {
        await expect(preparePackIcon(await drawn(10, 10, "image/jpeg"))).rejects.toMatchObject({
            reason: StickerImageError.UnsupportedType,
        });
    });
});
