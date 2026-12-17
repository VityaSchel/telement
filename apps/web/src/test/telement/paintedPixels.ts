/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { keyboardFocus, sendCdp } from "./computedStyle";

/** Renders the page at the given device pixel ratio, as a 2x screen does, until {@link resetPixelRatio}. */
export async function setPixelRatio(deviceScaleFactor: number): Promise<void> {
    await sendCdp("Emulation.setDeviceMetricsOverride", {
        width: innerWidth,
        height: innerHeight,
        deviceScaleFactor,
        mobile: false,
    });
}

export async function resetPixelRatio(): Promise<void> {
    await sendCdp("Emulation.clearDeviceMetricsOverride", {});
}

/**
 * The pixels the screen shows in the given area of the page, at the current device pixel ratio. The test runs in an
 * iframe of the page CDP captures, which may scale it.
 */
export async function screenPixels(area: { x: number; y: number; width: number; height: number }): Promise<ImageData> {
    const frame = window.frameElement!.getBoundingClientRect();
    const scale = frame.width / document.documentElement.clientWidth;
    const { data } = (await sendCdp("Page.captureScreenshot", {
        format: "png",
        clip: {
            x: frame.x + area.x * scale,
            y: frame.y + area.y * scale,
            width: area.width * scale,
            height: area.height * scale,
            scale: 1,
        },
    })) as { data: string };
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * The middles, from top to bottom, of what is drawn on a white page in each of the given boxes, such as a capital
 * letter's or the digits' ink, in CSS pixels of the page, all from one picture of the screen. A row of pixels counts
 * when its darkest one is at least 40% as dark as the box's, which leaves out the faint edges of antialiasing.
 */
export async function paintedMiddles(boxes: DOMRect[]): Promise<number[]> {
    const left = Math.floor(Math.min(...boxes.map((box) => box.left)));
    const top = Math.floor(Math.min(...boxes.map((box) => box.top)));
    const right = Math.ceil(Math.max(...boxes.map((box) => box.right)));
    const bottom = Math.ceil(Math.max(...boxes.map((box) => box.bottom)));
    const { data, width } = await screenPixels({ x: left, y: top, width: right - left, height: bottom - top });
    const scale = width / (right - left);

    return boxes.map((box) => {
        const [x0, x1] = [Math.floor(box.left) - left, Math.ceil(box.right) - left].map((x) => x * scale);
        const [y0, y1] = [Math.floor(box.top) - top, Math.ceil(box.bottom) - top].map((y) => y * scale);
        const rows = Array.from({ length: y1 - y0 }, (_, row) => {
            let darkest = 0;
            for (let x = x0; x < x1; x++) {
                const i = ((y0 + row) * width + x) * 4;
                darkest = Math.max(darkest, 765 - data[i] - data[i + 1] - data[i + 2]);
            }
            return darkest;
        });
        const threshold = 0.4 * Math.max(...rows);
        const drawn = rows.map((darkest) => darkest > threshold);
        return top + (y0 + (drawn.indexOf(true) + drawn.lastIndexOf(true) + 1) / 2) / scale;
    });
}

/** The color the screen shows at a point of the page, in CSS pixels, as `[red, green, blue]`. */
export async function screenColor(x: number, y: number): Promise<[number, number, number]> {
    const { data } = await screenPixels({ x: Math.round(x), y: Math.round(y), width: 1, height: 1 });
    return [data[0], data[1], data[2]];
}

/**
 * The outline that draws the focus ring of a focused element on `drawnBy`, the element itself or one inside it: its
 * own, or the one of its ::after for a ring drawn over what it holds, which covers it.
 */
async function focusRing(element: HTMLElement, drawnBy: HTMLElement): Promise<CSSStyleDeclaration> {
    await keyboardFocus(element);
    const style = getComputedStyle(drawnBy);
    return style.outlineStyle === "none" ? getComputedStyle(drawnBy, "::after") : style;
}

/**
 * Focuses the element from the keyboard and returns the colors the screen shows in the middle of its focus ring on
 * each side, left, top, right and bottom, and the ring's own color, which they all are where nothing cuts the ring.
 * The ring is drawn on `drawnBy`, by default the element itself.
 */
export async function focusRingSides(
    element: HTMLElement,
    drawnBy: HTMLElement = element,
): Promise<{ sides: string[]; ring: string }> {
    const { outlineOffset, outlineWidth, outlineColor } = await focusRing(element, drawnBy);
    const { left, top, right, bottom } = drawnBy.getBoundingClientRect();
    const [x, y] = [(left + right) / 2, (top + bottom) / 2];
    // From the element's edge to the middle of the ring, which an inset ring has inside the element
    const middle = parseFloat(outlineOffset) + parseFloat(outlineWidth) / 2;
    const points = [
        [left - middle, y],
        [x, top - middle],
        [right + middle - 1, y],
        [x, bottom + middle - 1],
    ];
    const sides: string[] = [];
    // One picture at a time, as pictures taken at once interfere
    for (const [px, py] of points) sides.push(`rgb(${(await screenColor(px, py)).join(", ")})`);
    return { sides, ring: outlineColor };
}

/**
 * Focuses the element from the keyboard and returns the colors the screen shows in the middle of its focus ring where
 * it rounds the top left and top right corners, if it follows curves of the given radii there, and the ring's own
 * color, which they both are where nothing cuts the ring. They are read from a picture at three times the pixels, so
 * that the curve's soft edges stay out of them. The ring is drawn on `drawnBy`, by default the element itself.
 */
export async function focusRingTopCorners(
    element: HTMLElement,
    [leftRadius, rightRadius]: [number, number],
    drawnBy: HTMLElement = element,
): Promise<{ corners: string[]; ring: string }> {
    const { outlineOffset, outlineWidth, outlineColor } = await focusRing(element, drawnBy);
    const { left, top, right } = drawnBy.getBoundingClientRect();
    const middle = parseFloat(outlineOffset) + parseFloat(outlineWidth) / 2;
    // On the corner's diagonal, halfway across the ring, whose middle follows a curve `middle` away from the corner's
    const inset = (radius: number): number => radius - (radius + middle) / Math.SQRT2;
    const points = [
        [left + inset(leftRadius), top + inset(leftRadius)],
        [right - inset(rightRadius), top + inset(rightRadius)],
    ];
    const scale = 3;
    await setPixelRatio(scale);
    try {
        const corners: string[] = [];
        for (const [x, y] of points) {
            const { data, width } = await screenPixels({ x: Math.floor(x), y: Math.floor(y), width: 1, height: 1 });
            const i = (Math.floor((y % 1) * scale) * width + Math.floor((x % 1) * scale)) * 4;
            corners.push(`rgb(${data[i]}, ${data[i + 1]}, ${data[i + 2]})`);
        }
        return { corners, ring: outlineColor };
    } finally {
        await resetPixelRatio();
    }
}
