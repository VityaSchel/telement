/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** The element that matches the selector, failing the test with the selector when none does. */
export function get(selector: string): HTMLElement {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`nothing matches ${selector}`);
    return element;
}

/** The box of the element that matches the selector. */
export function box(selector: string): DOMRect {
    return get(selector).getBoundingClientRect();
}

/**
 * Puts `html` on the page in a container of the theme, in Inter, and returns the container. The theme defines the emoji
 * font, which the app's font stack refers to; without it, Compound's font tokens fail.
 */
export function renderThemed(theme: string, html: string): HTMLElement {
    const stage = document.createElement("div");
    stage.className = theme;
    stage.style.cssText = "--emoji-font-family: ''; font-family: Inter";
    stage.innerHTML = html;
    document.body.append(stage);
    return stage;
}

/** The vertical middle of a box. */
export function middle({ top, height }: DOMRect): number {
    return top + height / 2;
}
