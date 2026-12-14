/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { fitWithin } from "../media/fitWithin";

/** How long a video may take to show its first frame before it is given up. */
const STILL_TIMEOUT_MS = 5_000;

/** Resolves once the video fires `ready`, and rejects when it fails to load or the signal fires. */
function once(video: HTMLVideoElement, ready: string, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        const settle = (done: () => void) => (): void => {
            video.removeEventListener(ready, onReady);
            video.removeEventListener("error", onError);
            signal.removeEventListener("abort", onError);
            done();
        };
        const onReady = settle(resolve);
        const onError = settle(() => reject(video.error ?? signal.reason));
        if (signal.aborted) return onError();
        video.addEventListener(ready, onReady);
        video.addEventListener("error", onError);
        signal.addEventListener("abort", onError);
    });
}

/**
 * The first frame of a video, such as a saved GIF's MP4 that came without a preview image, as an image at most `side`
 * pixels on its longer side, drawn by the browser's own decoder. Null when it can't be shown in time.
 */
export async function videoStill(video: Blob, side: number): Promise<Blob | null> {
    const url = URL.createObjectURL(video);
    const element = document.createElement("video");
    const signal = AbortSignal.timeout(STILL_TIMEOUT_MS);
    element.muted = true;
    element.playsInline = true;
    element.preload = "auto";
    try {
        const loaded = once(element, "loadeddata", signal);
        element.src = url;
        await loaded;
        // The frame shown once the first is sought, as the one loaded first may not be drawn yet
        const sought = once(element, "seeked", signal);
        element.currentTime = 0;
        await sought;
        const { videoWidth: width, videoHeight: height } = element;
        if (!width || !height) return null;
        const canvas = Object.assign(document.createElement("canvas"), fitWithin(width, height, side));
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
