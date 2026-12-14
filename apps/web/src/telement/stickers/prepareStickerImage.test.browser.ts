/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { blobIsAnimated } from "../../utils/Image";
import { preparePackIcon, prepareStickerImage } from "./prepareStickerImage";
import { StickerImageErrorReason } from "./stickerImageError";
import { writeWebm, type WebmFrame } from "./webmWriter";
import { handmadeTgs } from "./__mocks__/handmadeLottie";

async function fixture(name: string): Promise<Blob> {
    const response = await fetch(new URL(`../../../test/unit-tests/images/${name}`, import.meta.url));
    return response.blob();
}

/** Telement's hand-made test animation, 512×300 and a second long, as Telement converts it to WebM. */
async function ballWebm(): Promise<Blob> {
    const response = await fetch(new URL("../../../test/unit-tests/stickers/ball.webm", import.meta.url));
    return new Blob([await response.arrayBuffer()], { type: "video/webm" });
}

/** A WebM of `count` gray frames of this size, each lasting `frameMs`, encoded by the browser without alpha. */
async function encodedWebm(width: number, height: number, count: number, frameMs: number): Promise<Blob> {
    const chunks: EncodedVideoChunk[] = [];
    const encoder = new VideoEncoder({ output: (chunk) => chunks.push(chunk), error: (e) => fail(e) });
    encoder.configure({ codec: "vp09.00.31.08", width, height, bitrate: 100_000 });
    const pixels = new Uint8Array(width * height * 4).fill(128);
    for (let index = 0; index < count; index++) {
        const frame = new VideoFrame(pixels, {
            format: "RGBX",
            codedWidth: width,
            codedHeight: height,
            timestamp: index * frameMs * 1000,
        });
        encoder.encode(frame, { keyFrame: index === 0 });
        frame.close();
    }
    await encoder.flush();
    encoder.close();
    const frames: WebmFrame[] = chunks.map((chunk) => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        return { data, keyFrame: chunk.type === "key", timestamp: chunk.timestamp };
    });
    const webm = writeWebm({ codec: "V_VP9", width, height, frameDuration: frameMs * 1000, frames });
    return new Blob([webm], { type: "video/webm" });
}

function fail(error: unknown): never {
    throw error;
}

/** The alpha of a picture's pixel at a share of its width and height. */
async function alphaAt(blob: Blob, x: number, y: number): Promise<number> {
    const image = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    image.close();
    return context.getImageData(Math.floor(canvas.width * x), Math.floor(canvas.height * y), 1, 1).data[3];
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
    // "GIF89a", the logical screen with a two-color table, then the frames and the trailer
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

        expect(prepared).toMatchObject({ width: size[0], height: size[1], animated: false });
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
            reason: StickerImageErrorReason.TooBig,
        });
    });

    it("keeps a WebM video as it is, with its first frame, transparency and all, as a still", async () => {
        const webm = await ballWebm();

        const prepared = await prepareStickerImage(webm);

        expect(prepared).toMatchObject({ width: 512, height: 300, animated: true });
        expect(prepared.file).toBe(webm);
        const still = prepared.still!;
        expect([still.file.type, still.width, still.height]).toEqual(["image/webp", 256, 150]);
        await expect(sizeOf(still.file)).resolves.toEqual([256, 150]);
        // Transparent in its corner, and opaque in the ball resting at the bottom
        await expect(alphaAt(still.file, 0.02, 0.02)).resolves.toBe(0);
        await expect(alphaAt(still.file, 0.5, 0.62)).resolves.toBeGreaterThan(250);
    });

    it("converts a TGS animation to WebM, 512px on its longest side, or its own size without upscaling", async () => {
        const prepared = await prepareStickerImage(handmadeTgs({ width: 200, height: 100, seconds: 1 }));

        expect(prepared).toMatchObject({ width: 512, height: 256, animated: true });
        expect(prepared.file.type).toBe("video/webm");
        expect(prepared.still).toMatchObject({ width: 256, height: 128 });

        await expect(
            prepareStickerImage(handmadeTgs({ width: 100, height: 100, seconds: 1 }), { upscale: false }),
        ).resolves.toMatchObject({ width: 100, height: 100, still: { width: 100, height: 100 } });
    });

    it.each([
        ["longer than 3 seconds", 64, 64, 40, 100, StickerImageErrorReason.VideoTooLong],
        ["larger than 512px", 640, 360, 3, 100, StickerImageErrorReason.VideoTooBig],
    ])("refuses a WebM video %s", async (_, width, height, count, frameMs, reason) => {
        await expect(prepareStickerImage(await encodedWebm(width, height, count, frameMs))).rejects.toMatchObject({
            reason,
        });
    });

    it("takes a WebM video of 3 seconds", async () => {
        await expect(prepareStickerImage(await encodedWebm(64, 64, 30, 100))).resolves.toMatchObject({
            width: 64,
            height: 64,
            animated: true,
        });
    });

    it("tells when a WebM video can't be played", async () => {
        // A whole WebM file, whose one frame isn't VP9
        const frames = [{ data: new Uint8Array(64).fill(0xa5), keyFrame: true, timestamp: 0 }];
        const broken = new Blob([writeWebm({ codec: "V_VP9", width: 64, height: 64, frameDuration: 33_333, frames })]);

        await expect(prepareStickerImage(broken)).rejects.toMatchObject({
            reason: StickerImageErrorReason.VideoUnreadable,
        });
    });

    it("tells when an image can't be read", async () => {
        const broken = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])], {
            type: "image/png",
        });

        await expect(prepareStickerImage(broken)).rejects.toMatchObject({
            reason: StickerImageErrorReason.Undecodable,
        });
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

    it("takes a video's or an animation's first frame", async () => {
        const fromVideo = await preparePackIcon(await ballWebm());
        const fromAnimation = await preparePackIcon(handmadeTgs({ seconds: 1 }));

        await expect(sizeOf(fromVideo)).resolves.toEqual([128, 75]);
        await expect(sizeOf(fromAnimation)).resolves.toEqual([128, 128]);
        await expect(blobIsAnimated(fromAnimation)).resolves.toBe(false);
    });

    it("refuses what isn't a PNG, WebP or GIF image, a WebM video or a TGS animation", async () => {
        await expect(preparePackIcon(await drawn(10, 10, "image/jpeg"))).rejects.toMatchObject({
            reason: StickerImageErrorReason.UnsupportedType,
        });
    });
});
