/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { convertTgsToWebm, TARGET_VIDEO_BYTES } from "./convertTgs";
import { StickerImageErrorReason } from "./stickerImageError";
import {
    BALL_COLOR,
    ballGeometry,
    FLASH_COLORS,
    flashingLottie,
    handmadeLottie,
    handmadeTgs,
    SHADOW_OPACITY,
} from "./__mocks__/handmadeLottie";
import { findElement, findElements, ID, readEbml, readFloat, readText, readUint } from "./__mocks__/readWebm";

/** A video as a muted video element plays it: its length and size, and a frame drawn into a canvas. */
async function play(
    webm: Blob,
    seconds: number,
): Promise<{ duration: number; width: number; height: number; frame: ImageData }> {
    const url = URL.createObjectURL(webm);
    const video = document.createElement("video");
    video.muted = true;
    video.src = url;
    try {
        await new Promise((resolve, reject) => {
            video.onloadeddata = resolve;
            video.onerror = () => reject(new Error(`The video doesn't play: ${video.error?.message}`));
        });
        await new Promise((resolve) => {
            video.onseeked = resolve;
            video.currentTime = seconds;
        });
        const canvas = Object.assign(document.createElement("canvas"), {
            width: video.videoWidth,
            height: video.videoHeight,
        });
        const context = canvas.getContext("2d")!;
        context.drawImage(video, 0, 0);
        const frame = context.getImageData(0, 0, canvas.width, canvas.height);
        return { duration: video.duration, width: video.videoWidth, height: video.videoHeight, frame };
    } finally {
        URL.revokeObjectURL(url);
    }
}

function pixel(frame: ImageData, x: number, y: number): number[] {
    const offset = (Math.round(y) * frame.width + Math.round(x)) * 4;
    return Array.from(frame.data.subarray(offset, offset + 4));
}

describe("convertTgsToWebm", () => {
    it("converts a hand-made animation to a transparent WebM of half its frame rate that plays and moves", async () => {
        const webm = await convertTgsToWebm(handmadeTgs(), { upscale: true });

        expect(webm.type).toBe("video/webm");
        expect(webm.size).toBeLessThanOrEqual(TARGET_VIDEO_BYTES);
        const file = readEbml(new Uint8Array(await webm.arrayBuffer()));
        expect(readText(findElement(file, ID.DocType)!)).toBe("webm");
        expect(readText(findElement(file, ID.CodecID)!)).toBe("V_VP9");
        expect(readUint(findElement(file, ID.AlphaMode)!)).toBe(1);
        // 2 seconds at 60 frames a second become 60 frames at 30, each with its alpha
        expect(findElements(file, ID.Block)).toHaveLength(60);
        expect(findElements(file, ID.BlockAdditional)).toHaveLength(60);
        expect(readFloat(findElement(file, ID.Duration)!)).toBeCloseTo(2000, -1);

        const { duration, width, height, frame } = await play(webm, 0);
        expect(duration).toBeCloseTo(2, 1);
        expect([width, height]).toEqual([512, 512]);
        // Transparent around the shapes, the ball opaque in its blue, and its shadow half transparent
        const { centerX, floor, size, restY, bounce } = ballGeometry();
        expect(pixel(frame, 4, 4)[3]).toBe(0);
        const ball = pixel(frame, centerX, restY);
        expect(ball[3]).toBeGreaterThan(250);
        expect(ball[2]).toBeGreaterThan(ball[0]);
        expect(Math.abs(ball[2] - BALL_COLOR[2] * 255)).toBeLessThan(24);
        const shadow = pixel(frame, centerX - size * 0.45, floor);
        expect(shadow[3]).toBeGreaterThan(255 * (SHADOW_OPACITY / 100) - 40);
        expect(shadow[3]).toBeLessThan(255 * (SHADOW_OPACITY / 100) + 40);

        // Halfway, the ball is at its highest, so its resting place is clear
        const { frame: halfway } = await play(webm, 1);
        expect(pixel(halfway, centerX, restY)[2]).toBeLessThan(200);
        expect(pixel(halfway, centerX, restY - bounce)[3]).toBeGreaterThan(250);
    });

    it("converts an animation whose colors switch at once, where only the picture's encoder starts a key frame", async () => {
        const webm = await convertTgsToWebm(handmadeTgs(undefined, flashingLottie()), { upscale: true });

        // After the third switch, the square is in its fourth color, opaque, on a transparent ground
        const { frame } = await play(webm, 1.3);
        expect(pixel(frame, 4, 4)[3]).toBe(0);
        const square = pixel(frame, 256, 256);
        expect(square[3]).toBeGreaterThan(250);
        for (const [channel, value] of FLASH_COLORS[3].slice(0, 3).entries()) {
            expect(Math.abs(square[channel] - value * 255)).toBeLessThan(24);
        }
    });

    it("keeps a small animation at its own size unless asked to scale it up", async () => {
        const small = handmadeTgs({ width: 100, height: 100, seconds: 1 });

        await expect(play(await convertTgsToWebm(small, { upscale: false }), 0)).resolves.toMatchObject({
            width: 100,
            height: 100,
        });
        await expect(play(await convertTgsToWebm(small, { upscale: true }), 0)).resolves.toMatchObject({
            width: 512,
            height: 512,
        });
    });

    it("draws an animation of another shape at 512px on its longest side, with even sides", async () => {
        const wide = handmadeTgs({ width: 300, height: 175, frameRate: 30, seconds: 1 });

        const { width, height } = await play(await convertTgsToWebm(wide, { upscale: true }), 0);

        expect([width, height]).toEqual([512, 298]);
    });

    it("refuses an animation with an image, or longer or larger than Telegram's", async () => {
        const withImage = handmadeLottie();
        withImage.assets = [{ id: "image_0", w: 10, h: 10, u: "https://example.org/", p: "a.png", e: 0 }];

        await expect(convertTgsToWebm(handmadeTgs(undefined, withImage), { upscale: true })).rejects.toMatchObject({
            reason: StickerImageErrorReason.Unconvertible,
        });
        await expect(convertTgsToWebm(handmadeTgs({ seconds: 4 }), { upscale: true })).rejects.toMatchObject({
            reason: StickerImageErrorReason.VideoTooLong,
        });
        await expect(
            convertTgsToWebm(handmadeTgs({ width: 1024, height: 1024 }), { upscale: true }),
        ).rejects.toMatchObject({ reason: StickerImageErrorReason.VideoTooBig });
    });

    it("stops when asked to", async () => {
        const controller = new AbortController();
        controller.abort(new Error("Removed"));

        await expect(convertTgsToWebm(handmadeTgs(), { upscale: true, signal: controller.signal })).rejects.toThrow(
            "Removed",
        );
    });

    it("stops with the reason given when asked to while encoding, rather than calling the sticker unconvertible", async () => {
        const controller = new AbortController();
        const removed = new Error("Removed");
        const converting = convertTgsToWebm(handmadeTgs({ seconds: 3 }), {
            upscale: true,
            signal: controller.signal,
        });
        setTimeout(() => controller.abort(removed), 50);

        await expect(converting).rejects.toBe(removed);
    });
});
