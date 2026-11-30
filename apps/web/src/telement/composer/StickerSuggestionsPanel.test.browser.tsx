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
    MockViewModel as MockViewModelType,
    StickerItem,
    StickerSuggestionsViewSnapshot,
} from "@element-hq/web-shared-components";

// The package doesn't export its token stylesheet or its strings on their own
// eslint-disable-next-line no-restricted-imports
import telementTokens from "../../../../../packages/shared-components/src/telement/tokens.css?raw";
// eslint-disable-next-line no-restricted-imports
import sharedStrings from "../../../../../packages/shared-components/src/i18n/strings/en_EN.json";
import fontSizes from "../../../res/css/_font-sizes.pcss?raw";
import messageComposerStyles from "../../../res/css/views/rooms/_MessageComposer.pcss?raw";
import replyPreviewStyles from "../../../res/css/views/rooms/_ReplyPreview.pcss?raw";
import stickerSuggestionsStyles from "../../../res/css/telement/_StickerSuggestions.pcss?raw";
import { toBrowserCss } from "../../test/telement/browserCss";
import type { StickerSuggestionsPanel as StickerSuggestionsPanelType } from "./StickerSuggestionsPanel";

const TIMELINE_HEIGHT = 560;

let stylesheet: HTMLStyleElement;
let root: Root | undefined;
let StickerSuggestionsPanel: typeof StickerSuggestionsPanelType;
let MockViewModel: typeof MockViewModelType;

function stickers(count: number): StickerItem[] {
    const image = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>')}`;
    return Array.from({ length: count }, (_, index) => ({ id: `s${index}`, src: image, label: `Sticker ${index}` }));
}

/**
 * A room's body as RoomView lays it out: the timeline over the composer, which has a reply preview above its row and
 * the suggestions where MessageComposer puts them, first in its wrapper.
 */
function renderRoom(count: number, timelineClass = "mx_RoomView_timeline"): void {
    const container = document.createElement("div");
    container.className = "cpd-theme-light";
    document.body.append(container);
    const vm = new MockViewModel<StickerSuggestionsViewSnapshot>({
        stickers: stickers(count),
        selectedId: null,
        animation: "loop",
    });
    root = createRoot(container);
    flushSync(() =>
        root!.render(
            <div style={{ display: "flex", flexDirection: "column", width: 900 }}>
                <main className={timelineClass} style={{ height: TIMELINE_HEIGHT }} />
                <div className="mx_MessageComposer">
                    <div className="mx_MessageComposer_wrapper">
                        <StickerSuggestionsPanel vm={vm as never} />
                        <div className="mx_ReplyPreview">
                            <div className="mx_ReplyPreview_section">Reply to Alice</div>
                        </div>
                        <div className="mx_MessageComposer_row" style={{ height: 51 }} />
                    </div>
                </div>
            </div>,
        ),
    );
}

function box(selector: string): DOMRect {
    return document.querySelector(selector)!.getBoundingClientRect();
}

describe("StickerSuggestionsPanel", () => {
    beforeAll(async () => {
        // The package's emoji dependency reads Node's `process`, which only the package's own tests polyfill
        Object.assign(globalThis, { process: { env: {} } });
        const sharedComponents = await import("@element-hq/web-shared-components");
        ({ MockViewModel } = sharedComponents);
        sharedComponents.registerTranslations("en", sharedStrings);
        ({ StickerSuggestionsPanel } = await import("./StickerSuggestionsPanel"));
        stylesheet = document.createElement("style");
        stylesheet.textContent = `
            @layer compound-tokens, shared-components, app-web;
            @layer compound-tokens { ${compoundBase} ${compoundSemantic} ${compoundLightTheme} ${compoundLightSemantic} }
            @layer shared-components { ${telementTokens} }
            ${sharedComponentsStyles}
            @layer app-web {
                ${toBrowserCss(messageComposerStyles, fontSizes)}
                ${replyPreviewStyles}
                ${stickerSuggestionsStyles}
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

    it("sits over the timeline, docked on the composer's top line across its width, leaving the reply preview clear", async () => {
        renderRoom(6);
        await expect.poll(() => document.querySelector("[role=listbox]")).toBeTruthy();

        const suggestions = box(".mx_TelementStickerSuggestions");
        const wrapper = box(".mx_MessageComposer_wrapper");
        const timeline = box(".mx_RoomView_timeline");
        expect(suggestions.bottom).toBe(wrapper.top);
        expect(suggestions.bottom).toBeLessThanOrEqual(box(".mx_ReplyPreview").top);
        expect(suggestions.top).toBeGreaterThanOrEqual(timeline.top);
        expect([suggestions.left, suggestions.right]).toEqual([wrapper.left, wrapper.right]);
        // 876px of grid share 10 cells of at least 80px
        const cells = [...document.querySelectorAll("[role=option]")].map((cell) => cell.getBoundingClientRect());
        expect(cells.every((cell) => cell.top === cells[0].top)).toBe(true);
        expect(cells[0].width).toBeCloseTo(87.6, 1);
        expect(suggestions.height).toBeCloseTo(cells[0].height + 16 + 1, 1);
        expect(getComputedStyle(document.querySelector(".mx_TelementStickerSuggestions")!).zIndex).toBe("1001");
    });

    it("takes half the timeline's height at most and scrolls within it, in a thread too", async () => {
        for (const timelineClass of ["mx_RoomView_timeline", "mx_ThreadView_timelinePanelWrapper"]) {
            renderRoom(60, timelineClass);

            await expect.poll(() => box(".mx_TelementStickerSuggestions").height).toBe(TIMELINE_HEIGHT / 2);
            const scroller = document.querySelector("[role=listbox]")!.parentElement!;
            expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
            expect(box(".mx_TelementStickerSuggestions").bottom).toBe(box(".mx_MessageComposer_wrapper").top);

            root!.unmount();
            document.body.innerHTML = "";
        }
    });

    it("follows the timeline as it is resized", async () => {
        renderRoom(60);
        await expect.poll(() => box(".mx_TelementStickerSuggestions").height).toBe(TIMELINE_HEIGHT / 2);

        document.querySelector<HTMLElement>(".mx_RoomView_timeline")!.style.height = "401px";

        await expect.poll(() => box(".mx_TelementStickerSuggestions").height).toBe(200);
    });
});
