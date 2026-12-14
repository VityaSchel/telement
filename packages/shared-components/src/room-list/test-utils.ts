/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { expect } from "vitest";
import { cdp } from "vitest/browser";

/** The box of `element` in the viewport. */
export function rect(element: Element): DOMRect {
    return element.getBoundingClientRect();
}

/**
 * What `read` returns while the left mouse button is held on `target`. Through CDP, because userEvent can only click,
 * which releases the button before the test can look at it. The test runs in an iframe of the page CDP drives.
 */
export async function whilePressed<T>(target: HTMLElement, read: () => T): Promise<T> {
    const frame = window.frameElement!.getBoundingClientRect();
    const scale = frame.width / document.documentElement.clientWidth;
    const box = target.getBoundingClientRect();
    const x = frame.left + (box.left + box.width / 2) * scale;
    const y = frame.top + (box.top + box.height / 2) * scale;
    await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await cdp().send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    try {
        expect(target.matches(":active")).toBe(true);
        return read();
    } finally {
        await cdp().send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
    }
}

/** The baseline of an element's last line: the bottom of an empty inline block put at its end. */
export function baselineOf(element: Element): number {
    const probe = document.createElement("span");
    probe.style.display = "inline-block";
    element.append(probe);
    const baseline = rect(probe).bottom;
    probe.remove();
    return baseline;
}

/** The cap height of an element's font. */
export function capHeightOf(element: Element): number {
    const probe = document.createElement("span");
    probe.style.cssText = "position: absolute; display: block; block-size: 1cap;";
    element.append(probe);
    const height = rect(probe).height;
    probe.remove();
    return height;
}
