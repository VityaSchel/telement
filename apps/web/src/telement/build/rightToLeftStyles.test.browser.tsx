/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import React from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { PinnedMarkView } from "@element-hq/web-shared-components";
import sharedComponentsStyles from "@element-hq/web-shared-components/dist/element-web-shared-components.css?raw";

let stylesheet: HTMLStyleElement;
let root: Root | undefined;
const pageLanguage = document.documentElement.lang;

/** Which way the pinned mark's pin leans, as the component library's built styles turn it. */
function pinTiltIn(container: HTMLElement): "clockwise" | "counterclockwise" {
    document.body.append(container);
    root = createRoot(container);
    flushSync(() => root!.render(<PinnedMarkView />));
    const { b } = new DOMMatrix(getComputedStyle(container.querySelector("svg")!).transform);
    return b > 0 ? "clockwise" : "counterclockwise";
}

describe("The component library's built right-to-left styles", () => {
    beforeAll(() => {
        stylesheet = document.createElement("style");
        stylesheet.textContent = sharedComponentsStyles;
        document.head.append(stylesheet);
    });

    afterAll(() => {
        stylesheet.remove();
    });

    afterEach(() => {
        root?.unmount();
        root = undefined;
        document.body.innerHTML = "";
        document.documentElement.lang = pageLanguage;
    });

    it("mirror what sits in right-to-left text", () => {
        const container = document.createElement("div");
        container.dir = "rtl";

        expect(pinTiltIn(container)).toBe("counterclockwise");
    });

    it("leave a left-to-right page in a right-to-left language unmirrored", () => {
        document.documentElement.lang = "he";

        expect(pinTiltIn(document.createElement("div"))).toBe("clockwise");
    });
});
