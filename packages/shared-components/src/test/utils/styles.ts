/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/**
 * What a color token resolves to inside `scope`, such as a theme container, as the computed `property`: a probe there
 * takes the token's value. A CSS color that isn't a token, such as a system color in forced colors, is taken as it is.
 */
export function tokenColor(
    token: string,
    scope: Element = document.body,
    property: "color" | "backgroundColor" = "color",
): string {
    const probe = document.createElement("div");
    probe.style[property] = token.startsWith("--") ? `var(${token})` : token;
    scope.append(probe);
    const color = getComputedStyle(probe)[property];
    probe.remove();
    return color;
}

/** Where a node's text is drawn. */
export function textBox(node: Node): DOMRect {
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect();
}

/** A color's channels, from `rgb()`, `rgba()` or the `color(srgb …)` that `color-mix()` computes to, in 0-255. */
export function colorChannels(color: string): [number, number, number, number] {
    const srgb = color.match(/^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/);
    if (srgb) {
        const [red, green, blue] = srgb.slice(1, 4).map((channel) => Number(channel) * 255);
        return [red, green, blue, srgb[4] === undefined ? 1 : Number(srgb[4])];
    }
    const [red, green, blue, alpha = 1] = color.match(/[\d.]+/g)!.map(Number);
    return [red, green, blue, alpha];
}

/** The color `top`, which may be translucent, drawn over the opaque `bottom`. */
export function composite(top: string, bottom: string): [number, number, number] {
    const [red, green, blue, alpha] = colorChannels(top);
    const under = colorChannels(bottom);
    return [red, green, blue].map((channel, i) => channel * alpha + under[i] * (1 - alpha)) as [number, number, number];
}

/**
 * The color the screen shows for colors drawn over each other, the opaque `bottom` first and each of `layers`, which
 * may be translucent, over what is under it, as an opaque `rgb()` color.
 */
export function compositeColor(bottom: string, ...layers: string[]): string {
    const channels = layers.reduce((under, layer) => `rgb(${composite(layer, under).join(", ")})`, bottom);
    return `rgb(${colorChannels(channels).slice(0, 3).join(", ")})`;
}

/** WCAG's relative luminance of an opaque color. */
export function luminance(color: string): number {
    const [red, green, blue] = colorChannels(color).map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** WCAG's contrast ratio between two opaque colors. */
export function contrast(first: string, second: string): number {
    const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
    return (lighter + 0.05) / (darker + 0.05);
}

/** WCAG's contrast ratio between `top` drawn over the opaque `bottom` and `bottom` itself. */
export function contrastOver(top: string, bottom: string): number {
    return contrast(`rgb(${composite(top, bottom).join(", ")})`, bottom);
}
