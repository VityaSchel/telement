/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { TooltipProvider } from "@vector-im/compound-web";
import compoundBase from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-base.css?raw";
import compoundSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-semantic.css?raw";
import compoundDarkTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-dark-base.css?raw";
import compoundDarkSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-dark-semantic.css?raw";
import compoundStyles from "@vector-im/compound-web/dist/style.css?raw";
import sharedComponentsStyles from "@element-hq/web-shared-components/dist/element-web-shared-components.css?raw";
import type {
    DocumentLightboxViewActions,
    DocumentLightboxViewSnapshot,
    DocumentLightboxView as DocumentLightboxViewType,
    MockViewModel as MockViewModelType,
} from "@element-hq/web-shared-components";

// The package doesn't export its token stylesheet on its own
// eslint-disable-next-line no-restricted-imports
import telementTokens from "../../../../../packages/shared-components/src/telement/tokens.css?raw";
import pdfViewerStyles from "../../../res/css/views/right_panel/_PdfViewer.pcss?raw";
import pdfPageStyles from "../../usercontent/pdf/index.pcss?raw";
import { toBrowserCss } from "../../test/telement/browserCss";
import { screenColor } from "../../test/telement/paintedPixels";

let stylesheet: HTMLStyleElement;
let root: Root | undefined;
let DocumentLightboxView: typeof DocumentLightboxViewType;
let MockViewModel: typeof MockViewModelType;

const snapshot: DocumentLightboxViewSnapshot = {
    canViewSender: false,
    title: "report.pdf",
    pageCount: 2,
    currentPage: 1,
    pageInput: "1",
    canZoom: true,
    canSave: false,
    saving: false,
    hasOptions: false,
    optionsOpen: false,
    highContrast: false,
};

const noop = (): void => {};
const actions: DocumentLightboxViewActions = {
    onClose: noop,
    onSaveClick: noop,
    onOptionsClick: noop,
    onSenderClick: noop,
    onDateClick: noop,
    zoomIn: noop,
    zoomOut: noop,
    onPageInputChange: noop,
    onPageInputBlur: noop,
    onPageInputCancel: noop,
    onPageSubmit: noop,
};

/** The usercontent page with its stylesheet and one small page, which the frame shows the viewer's backdrop around. */
const PAGE = `<!doctype html>
<html>
    <head><style>${pdfPageStyles}</style></head>
    <body>
        <div id="container">
            <div id="viewer" class="pdfViewer"><div class="page" style="width: 200px; height: 260px"></div></div>
        </div>
    </body>
</html>`;

/** The document viewer showing a PDF frame, over the lightbox's black backdrop, in the app's light or dark theme. */
async function renderPdfFrame(theme: "light" | "dark"): Promise<HTMLIFrameElement> {
    // What the themes set on the page (_light.pcss, _dark.pcss)
    document.body.style.colorScheme = theme;
    const container = document.createElement("div");
    container.style.cssText = "width: 960px; height: 600px; display: flex; background: #000";
    document.body.append(container);
    const vm = Object.assign(new MockViewModel<DocumentLightboxViewSnapshot>(snapshot), actions);
    root = createRoot(container);
    flushSync(() =>
        root!.render(
            h(
                TooltipProvider,
                null,
                h(
                    DocumentLightboxView,
                    { vm },
                    h(
                        "div",
                        { style: { position: "relative" } },
                        h("iframe", { className: "mx_PdfViewer_iframe", srcDoc: PAGE }),
                    ),
                ),
            ),
        ),
    );
    const frame = container.querySelector("iframe")!;
    await vi.waitFor(() => expect(frame.contentDocument?.querySelector(".page")).toBeTruthy());
    // The page is painted a frame after it loads
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return frame;
}

describe("PDF frame in the document viewer", () => {
    beforeAll(async () => {
        // The package's emoji dependency reads Node's `process`, which only the package's own tests polyfill
        Object.assign(globalThis, { process: { env: {} } });
        ({ DocumentLightboxView, MockViewModel } = await import("@element-hq/web-shared-components"));
        stylesheet = document.createElement("style");
        stylesheet.textContent = `
            @layer compound-tokens, compound-web, shared-components, app-web;
            @layer compound-tokens { ${compoundBase} ${compoundSemantic} ${compoundDarkTheme} ${compoundDarkSemantic} }
            @layer compound-web { ${compoundStyles} }
            @layer shared-components { ${telementTokens} }
            ${sharedComponentsStyles}
            @layer app-web { ${toBrowserCss(pdfViewerStyles)} }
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
        document.body.style.colorScheme = "";
    });

    it.each(["dark", "light"] as const)(
        "shows the viewer's dark backdrop around the pages in the %s theme, not a white frame",
        async (theme) => {
            const frame = await renderPdfFrame(theme);
            const area = frame.getBoundingClientRect();

            const beside = await screenColor(area.right - 40, area.top + area.height / 2);

            expect(Math.max(...beside)).toBeLessThan(40);
        },
    );

    it.each(["dark", "light"] as const)(
        "gives the frame and its page the dark viewer's color scheme in the %s theme",
        async (theme) => {
            const frame = await renderPdfFrame(theme);

            // Browsers paint a frame opaque in its own scheme's canvas color when its scheme and the page's differ
            expect(getComputedStyle(frame).colorScheme).toBe("dark");
            expect(getComputedStyle(frame.contentDocument!.documentElement).colorScheme).toBe("dark");
        },
    );

    it("keeps the pages white", async () => {
        const frame = await renderPdfFrame("dark");
        const page = frame.contentDocument!.querySelector(".page")!.getBoundingClientRect();
        const area = frame.getBoundingClientRect();

        const color = await screenColor(area.left + page.left + page.width / 2, area.top + page.top + page.height / 2);
        expect(Math.min(...color)).toBeGreaterThan(240);
    });
});
