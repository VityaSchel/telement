/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/**
 * Where the baseline of an element's last line of text is: an empty inline-block at the end of its text sits on it.
 * The element's children move into a span that holds it, so it is read last.
 */
export function baselineOf(element: Element): number {
    const text = document.createElement("span");
    text.append(...element.childNodes);
    const probe = document.createElement("span");
    probe.style.cssText = "display: inline-block; width: 0; height: 0";
    text.append(probe);
    element.append(text);
    return probe.getBoundingClientRect().bottom;
}
