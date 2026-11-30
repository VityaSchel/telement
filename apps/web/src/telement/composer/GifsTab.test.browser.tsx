/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import React from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import compoundBase from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-base.css?raw";
import compoundSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-semantic.css?raw";
import compoundLightTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-base.css?raw";
import compoundLightSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-semantic.css?raw";
import sharedComponentsStyles from "@element-hq/web-shared-components/dist/element-web-shared-components.css?raw";
import type {
    ComposerDrawerView as ComposerDrawerViewType,
    GifPickerGif,
    GifPickerView as GifPickerViewType,
    GifPickerViewSnapshot,
    MockViewModel as MockViewModelType,
} from "@element-hq/web-shared-components";

// The package doesn't export its token stylesheet or its strings on their own
// eslint-disable-next-line no-restricted-imports
import telementTokens from "../../../../../packages/shared-components/src/telement/tokens.css?raw";
// eslint-disable-next-line no-restricted-imports
import sharedStrings from "../../../../../packages/shared-components/src/i18n/strings/en_EN.json";
import contextualMenuStyles from "../../../res/css/structures/_ContextualMenu.pcss?raw";
import composerDrawerStyles from "../../../res/css/telement/_ComposerDrawer.pcss?raw";
import { toBrowserCss } from "../../test/telement/browserCss";

let stylesheet: HTMLStyleElement;
let root: Root | undefined;
let ComposerDrawerView: typeof ComposerDrawerViewType;
let GifPickerView: typeof GifPickerViewType;
let MockViewModel: typeof MockViewModelType;

function gifs(count: number): GifPickerGif[] {
    // A wide picture, which the cells crop
    const image = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 356 200"><rect width="356" height="200" fill="#3f86c6"/></svg>')}`;
    return Array.from({ length: count }, (_, index) => ({ id: `g${index}`, src: image, label: `GIF ${index + 1}` }));
}

/** The drawer as ComposerDrawerButton opens it, on its GIFs tab. */
function renderDrawer(changes: Partial<GifPickerViewSnapshot> = {}): void {
    const container = document.createElement("div");
    container.className = "cpd-theme-light";
    document.body.append(container);
    const drawerVm = new MockViewModel({
        tabs: [
            { id: "emoji", label: "Emoji" },
            { id: "stickers", label: "Stickers" },
            { id: "gifs", label: "GIFs" },
        ],
        activeTab: "gifs",
    });
    const gifsVm = new MockViewModel<GifPickerViewSnapshot>({
        tabs: [
            { id: "trending", kind: "trending", label: "Trending" },
            { id: "emoji:laugh", kind: "emoji", label: "laugh", emoji: "😂" },
        ],
        selectedTab: "trending",
        query: "",
        gifs: gifs(12),
        status: "ready",
        more: "none",
        showsSavedGifs: false,
        showPrivacyNotice: false,
        animation: "still",
        ...changes,
    });
    root = createRoot(container);
    flushSync(() =>
        root!.render(
            <div className="mx_ContextualMenu mx_TelementComposerDrawer_menu" style={{ position: "static" }}>
                <ComposerDrawerView vm={drawerVm as never} className="mx_TelementComposerDrawer">
                    <GifPickerView vm={gifsVm as never} />
                </ComposerDrawerView>
            </div>,
        ),
    );
}

function box(element: Element | null): DOMRect {
    return element!.getBoundingClientRect();
}

describe("the GIFs tab in the composer drawer", () => {
    beforeAll(async () => {
        // The package's emoji dependency reads Node's `process`, which only the package's own tests polyfill
        Object.assign(globalThis, { process: { env: {} } });
        const sharedComponents = await import("@element-hq/web-shared-components");
        ({ ComposerDrawerView, GifPickerView, MockViewModel } = sharedComponents);
        sharedComponents.registerTranslations("en", sharedStrings);
        stylesheet = document.createElement("style");
        stylesheet.textContent = `
            @layer compound-tokens, shared-components, app-web;
            @layer compound-tokens { ${compoundBase} ${compoundSemantic} ${compoundLightTheme} ${compoundLightSemantic} }
            @layer shared-components { ${telementTokens} }
            ${sharedComponentsStyles}
            @layer app-web {
                ${toBrowserCss(contextualMenuStyles)}
                ${composerDrawerStyles}
            }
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

    it("lays the GIFs out in Telegram's three columns of 107 × 100 cells, 2px apart, on the search's 8px inset", async () => {
        renderDrawer();
        await expect.poll(() => document.querySelectorAll("[role=gridcell]").length).toBeGreaterThan(9);

        const drawer = box(document.querySelector(".mx_TelementComposerDrawer"));
        const search = box(document.querySelector("input")!.parentElement);
        const cells = [...document.querySelectorAll("[role=gridcell]")].map((cell) => cell.getBoundingClientRect());
        expect(drawer.width).toBe(340);
        expect(search.left - drawer.left).toBe(8);
        expect(cells[0].left).toBe(search.left);
        expect(cells[2].right).toBeCloseTo(search.right, 1);
        expect(cells.slice(0, 3).map((cell) => Math.round(cell.width))).toEqual([107, 107, 107]);
        expect(cells.slice(0, 6).map((cell) => cell.height)).toEqual([100, 100, 100, 100, 100, 100]);
        expect(cells[1].left - cells[0].right).toBeCloseTo(2, 1);
        expect(cells[3].top - cells[0].bottom).toBe(2);
        expect(cells[0].top - search.bottom).toBe(8);
        const image = document.querySelector("[role=gridcell] img")!;
        expect(box(image).height).toBe(100);
        expect(getComputedStyle(image).objectFit).toBe("cover");
        expect(getComputedStyle(image.parentElement!).borderRadius).toBe("0px");
    });

    it("is as tall as the other tabs, its tabs at the bottom, and scrolls the grid under the strip", async () => {
        renderDrawer({ gifs: gifs(30) });
        await expect.poll(() => document.querySelectorAll("[role=gridcell]").length).toBeGreaterThan(9);

        const picker = box(document.querySelector("section[aria-label=GIFs]"));
        expect(picker.height).toBe(Math.min(450, document.documentElement.clientHeight * 0.8));
        const drawerTabs = box(document.querySelector("[role=tablist]:not([aria-label='GIF lists'])"));
        expect(drawerTabs.top).toBeGreaterThanOrEqual(picker.bottom);
        const body = document.querySelector("[role=grid]")!.closest<HTMLElement>("[class*=body]")!;
        expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
    });
});
