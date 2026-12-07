/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** How long a video may take to show its first frame before it is given up. */
const STILL_TIMEOUT_MS = 5_000;

/**
 * The first frame of a video, such as a saved GIF's MP4 that came without a preview image, as an image at most `side`
 * pixels on its longer side, drawn by the browser's own decoder. Null when it can't be shown in time.
 */
export async function videoStill(video: Blob, side: number): Promise<Blob | null> {
    const url = URL.createObjectURL(video);
    const element = document.createElement("video");
    element.muted = true;
    element.playsInline = true;
    element.preload = "auto";
    try {
        await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error("The video took too long to load")), STILL_TIMEOUT_MS);
            const settle = (done: () => void) => (): void => {
                clearTimeout(timer);
                done();
            };
            element.addEventListener("loadeddata", settle(resolve), { once: true });
            element.addEventListener(
                "error",
                settle(() => reject(element.error)),
                { once: true },
            );
            element.src = url;
        });
        const { videoWidth: width, videoHeight: height } = element;
        if (!width || !height) return null;
        const scale = Math.min(1, side / Math.max(width, height));
        const canvas = Object.assign(document.createElement("canvas"), {
            width: Math.round(width * scale),
            height: Math.round(height * scale),
        });
        const context = canvas.getContext("2d");
        if (!context) return null;
        context.drawImage(element, 0, 0, canvas.width, canvas.height);
        return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.9));
    } catch {
        return null;
    } finally {
        element.removeAttribute("src");
        element.load();
        URL.revokeObjectURL(url);
    }
}
