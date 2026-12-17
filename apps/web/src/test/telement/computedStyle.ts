/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { expect } from "vitest";
import { cdp, userEvent } from "vitest/browser";

// The style helpers of the shared components' tests, which these tests share
// eslint-disable-next-line no-restricted-imports
export {
    colorChannels,
    composite,
    compositeColor,
    contrast,
    contrastOver,
    luminance,
    textBox,
    tokenColor,
} from "../../../../../packages/shared-components/src/test/utils/styles";

/** The computed style once the element's transitions have run. */
export function settledStyle(element: Element): CSSStyleDeclaration {
    for (const animation of element.getAnimations()) animation.finish();
    return getComputedStyle(element);
}

/** Focuses the element as the keyboard does, so that it matches :focus-visible, and returns its computed style. */
export async function keyboardFocus(element: HTMLElement): Promise<CSSStyleDeclaration> {
    await userEvent.keyboard("{Shift}");
    element.focus();
    expect(element.matches(":focus-visible")).toBe(true);
    return getComputedStyle(element);
}

/** The outline's style, width and offset, such as `solid 2px -2px`. */
export function outlineRing(style: CSSStyleDeclaration): string {
    return `${style.outlineStyle} ${style.outlineWidth} ${style.outlineOffset}`;
}

/** Holds Space on a focused `<button>`, which keeps it `:active` until `[/Space]` releases it. */
export async function press(button: HTMLElement): Promise<CSSStyleDeclaration> {
    button.focus();
    await userEvent.keyboard("[Space>]");
    return settledStyle(button);
}

/**
 * Sends a command over the browser's CDP session. The session's `send` comes from the Playwright provider's types, which
 * only the browser tests' type check loads: in the app's own, they would change the types of the DOM.
 */
export function sendCdp(method: string, params: Record<string, unknown>): Promise<unknown> {
    type Session = { send(method: string, params: Record<string, unknown>): Promise<unknown> };
    return (cdp() as unknown as Session).send(method, params);
}

/**
 * Presses or releases the left mouse button over the element's center. Through CDP, because userEvent can only click,
 * which releases the button before the test can look at it. The test runs in an iframe of the page CDP drives.
 */
export async function mouseButton(type: "mousePressed" | "mouseReleased", target: Element): Promise<void> {
    const frame = window.frameElement!.getBoundingClientRect();
    const scale = frame.width / document.documentElement.clientWidth;
    const box = target.getBoundingClientRect();
    const x = frame.left + (box.left + box.width / 2) * scale;
    const y = frame.top + (box.top + box.height / 2) * scale;
    await sendCdp("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await sendCdp("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
}

/** The background of `element`, by default the pressed one itself, while the mouse button is held on `pressed`. */
export async function pressedFill(pressed: HTMLElement, element: HTMLElement = pressed): Promise<string> {
    await mouseButton("mousePressed", pressed);
    try {
        expect(pressed.matches(":active")).toBe(true);
        return settledStyle(element).backgroundColor;
    } finally {
        await mouseButton("mouseReleased", pressed);
    }
}

/** The background of `element`, by default the hovered one itself, while the pointer is on `hovered`. */
export async function hoveredFill(hovered: HTMLElement, element: HTMLElement = hovered): Promise<string> {
    await userEvent.hover(hovered);
    return settledStyle(element).backgroundColor;
}
