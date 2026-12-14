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
