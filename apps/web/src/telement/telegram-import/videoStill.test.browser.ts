/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { videoStill } from "./videoStill";

/** Telement's hand-made test animation, 512×300 and a second long, a ball on a transparent background. */
async function ballWebm(): Promise<Blob> {
    const response = await fetch(new URL("../../../test/unit-tests/stickers/ball.webm", import.meta.url));
    return new Blob([await response.arrayBuffer()], { type: "video/webm" });
}

/** A picture's size and its alpha at a share of its width and height. */
async function inspect(blob: Blob, x: number, y: number): Promise<{ width: number; height: number; alpha: number }> {
    const image = await createImageBitmap(blob);
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    image.close();
    const alpha = context.getImageData(Math.floor(canvas.width * x), Math.floor(canvas.height * y), 1, 1).data[3];
    return { width: canvas.width, height: canvas.height, alpha };
}

describe("videoStill", () => {
    it("draws the video's first frame within the side, as WebP", async () => {
        const still = await videoStill(await ballWebm(), 96);

        expect(still?.type).toBe("image/webp");
        const ball = await inspect(still!, 0.5, 0.62);
        expect([ball.width, ball.height]).toEqual([96, 56]);
        expect(ball.alpha).toBeGreaterThan(250);
        await expect(inspect(still!, 0.02, 0.02)).resolves.toMatchObject({ alpha: 0 });
    });

    it("gives none for a file that isn't a video", async () => {
        await expect(videoStill(new Blob(["not a video"], { type: "video/mp4" }), 96)).resolves.toBeNull();
    });
});
