/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import React from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import compoundBase from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-base.css?raw";
import compoundSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-semantic.css?raw";
import compoundLightTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-base.css?raw";
import compoundLightSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-semantic.css?raw";

import type ScrollPanelType from "./ScrollPanel";
import fontSizes from "../../../res/css/_font-sizes.pcss?raw";
import roomViewStyles from "../../../res/css/structures/_RoomView.pcss?raw";
import focusRing from "../../../res/css/telement/FocusRing.pcss?raw";
import lightTheme from "../../../res/themes/light/css/_light.pcss?raw";
import { toBrowserCss } from "../../test/telement/browserCss";

let ScrollPanel: typeof ScrollPanelType;
let stylesheet: HTMLStyleElement;
let root: Root | undefined;

/** A room's timeline with a date and a message that has a reaction, as the room, a thread and the side panels show. */
function renderTimeline(): HTMLElement {
    const container = document.createElement("div");
    container.className = "cpd-theme-light";
    document.body.append(container);
    root = createRoot(container);
    flushSync(() =>
        root!.render(
            <ScrollPanel className="mx_RoomView_messagePanel" style={{ height: "400px" }}>
                <li>
                    <h2>Today</h2>
                </li>
                <li>
                    <p>Lunch at noon?</p>
                    <button type="button">👍 2</button>
                </li>
            </ScrollPanel>,
        ),
    );
    return container.querySelector<HTMLElement>(".mx_RoomView_messagePanel")!;
}

describe("ScrollPanel", () => {
    beforeAll(async () => {
        // The shared components' emoji dependency reads Node's `process`, which only their own tests polyfill
        Object.assign(globalThis, { process: { env: {} } });
        ({ default: ScrollPanel } = await import("./ScrollPanel"));
        stylesheet = document.createElement("style");
        stylesheet.textContent = `
            @layer compound-tokens, app-web;
            @layer compound-tokens {
                ${focusRing} ${compoundBase} ${compoundSemantic} ${compoundLightTheme} ${compoundLightSemantic}
            }
            @layer app-web { ${toBrowserCss(roomViewStyles, fontSizes, lightTheme)} }
        `;
        document.head.append(stylesheet);
    });

    afterAll(() => {
        stylesheet.remove();
    });

    afterEach(() => {
        root?.unmount();
        root = undefined;
        document.body.innerHTML = "";
    });

    it("draws no focus ring around a timeline when a key is pressed after a click on it", async () => {
        const timeline = renderTimeline();

        await userEvent.click(timeline.querySelector("h2")!);
        await userEvent.keyboard("{ArrowDown}");

        expect(timeline).toHaveFocus();
        expect(timeline.matches(":focus-visible")).toBe(true);
        expect(getComputedStyle(timeline).outlineStyle).toBe("none");

        // The controls in its messages still show the app's ring
        await userEvent.tab();
        const reaction = timeline.querySelector("button")!;
        expect(reaction).toHaveFocus();
        expect(getComputedStyle(reaction).outlineStyle).toBe("solid");
    });
});
