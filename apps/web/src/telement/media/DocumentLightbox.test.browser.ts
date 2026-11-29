/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { createElement, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import FocusLock from "react-focus-lock";
import { Avatar, TooltipProvider } from "@vector-im/compound-web";
import {
    CloseIcon,
    DownloadIcon,
    OverflowHorizontalIcon,
    ZoomInIcon,
    ZoomOutIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";
import compoundBase from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-base.css?raw";
import compoundSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-semantic.css?raw";
import compoundLightTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-base.css?raw";
import compoundLightSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-semantic.css?raw";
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

// The package doesn't export its token stylesheet or its strings on their own
// eslint-disable-next-line no-restricted-imports
import telementTokens from "../../../../../packages/shared-components/src/telement/tokens.css?raw";
// eslint-disable-next-line no-restricted-imports
import sharedStrings from "../../../../../packages/shared-components/src/i18n/strings/en_EN.json";
import fontSizes from "../../../res/css/_font-sizes.pcss?raw";
import focusRing from "../../../res/css/telement/FocusRing.pcss?raw";
import imageViewStyles from "../../../res/css/views/elements/_ImageView.pcss?raw";
import lightTheme from "../../../res/themes/light/css/_light.pcss?raw";
import { toBrowserCss } from "../../test/telement/browserCss";
import { loadInter } from "../../test/telement/fonts";

const h = createElement;
const markup = (node: ReactNode): string => renderToStaticMarkup(node);
const noop = (): void => {};

let stylesheet: HTMLStyleElement;
let removeInter: () => void;
let root: Root | undefined;
let DocumentLightboxView: typeof DocumentLightboxViewType;
let MockViewModel: typeof MockViewModelType;

const imageButton = (label: string, icon: ReactNode, extraClass = ""): string => `
    <div class="mx_AccessibleButton mx_ImageView_button${extraClass}" role="button" tabindex="0" aria-label="${label}">
        ${markup(icon)}
    </div>`;

/** ImageView for a message over the lightbox, without the rotate buttons that the document viewer drops. */
function imageViewHtml(): string {
    const avatar = markup(h(Avatar, { id: "@alice:example.org", name: "Alice", size: "32px", type: "round" }));
    return `
        <div class="cpd-theme-dark mx_ImageView" role="dialog" aria-label="Image view">
            <div class="mx_ImageView_panel">
                <div class="mx_ImageView_info_wrapper">
                    ${avatar}
                    <div class="mx_ImageView_info"><div class="mx_ImageView_info_sender">Alice</div></div>
                </div>
                <div class="mx_ImageView_title">report.pdf (64.8 KB)</div>
                <div class="mx_ImageView_toolbar">
                    ${imageButton("Zoom out", h(ZoomOutIcon))}
                    ${imageButton("Zoom in", h(ZoomInIcon))}
                    ${imageButton("Save as…", h(DownloadIcon))}
                    ${imageButton("Options", h(OverflowHorizontalIcon), " mx_ImageView_button_more")}
                    ${imageButton("Close", h(CloseIcon))}
                </div>
            </div>
            <div class="mx_ImageView_image_wrapper"></div>
        </div>
    `;
}

const snapshot: DocumentLightboxViewSnapshot = {
    senderName: "Alice",
    senderId: "@alice:example.org",
    canViewSender: false,
    dateLabel: "Thu, Nov 26, 2026, 10:05 AM",
    dateHref: "#",
    title: "report.pdf (64.8 KB)",
    pageCount: 0,
    currentPage: 1,
    pageInput: "1",
    canZoom: true,
    canSave: true,
    saving: false,
    hasOptions: true,
    optionsOpen: false,
    highContrast: false,
};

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

/** Both viewers in the same 960 × 300 window, the picture viewer above the document viewer. */
function renderViewers(): { image: HTMLElement; document: HTMLElement } {
    const container = window.document.createElement("div");
    container.className = "cpd-theme-light";
    window.document.body.append(container);
    const frame = (id: string, child: ReactNode, html?: string): ReactNode =>
        h(
            "div",
            {
                id,
                style: { width: "960px", height: "300px", display: "flex", background: "#000" },
                dangerouslySetInnerHTML: html ? { __html: html } : undefined,
            },
            child,
        );
    const vm = Object.assign(new MockViewModel<DocumentLightboxViewSnapshot>(snapshot), actions);
    root = createRoot(container);
    flushSync(() =>
        root!.render(
            h(
                TooltipProvider,
                null,
                frame("image", undefined, imageViewHtml()),
                frame("document", h(DocumentLightboxView, { vm })),
            ),
        ),
    );
    return {
        image: window.document.querySelector<HTMLElement>("#image [role=dialog]")!,
        document: window.document.querySelector<HTMLElement>("#document [role=dialog]")!,
    };
}

/** The document viewer in the focus lock that DocumentLightboxDialog puts it in, once the lock has moved the focus in. */
async function renderInFocusLock(onClose = noop): Promise<HTMLElement> {
    const container = window.document.createElement("div");
    container.style.cssText = "width: 960px; height: 300px; display: flex";
    window.document.body.append(container);
    const vm = Object.assign(new MockViewModel<DocumentLightboxViewSnapshot>(snapshot), { ...actions, onClose });
    root = createRoot(container);
    flushSync(() =>
        root!.render(h(TooltipProvider, null, h(FocusLock, { returnFocus: true }, h(DocumentLightboxView, { vm })))),
    );
    const viewer = document.querySelector<HTMLElement>("[role=dialog]")!;
    await expect.poll(() => viewer.contains(document.activeElement)).toBe(true);
    return viewer;
}

function textElement(viewer: HTMLElement, text: string): HTMLElement {
    return [...viewer.querySelectorAll<HTMLElement>("span, div")].find((node) => node.textContent === text)!;
}

function box(element: Element): DOMRect {
    return element.getBoundingClientRect();
}

function button(viewer: HTMLElement, label: string): HTMLElement {
    return viewer.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
}

/** Where each of the viewer's buttons sits in its bar and where its icon sits in it. */
function buttonGeometry(viewer: HTMLElement, label: string): number[] {
    const bar = box(viewer.firstElementChild!);
    const outer = box(button(viewer, label));
    const icon = box(button(viewer, label).querySelector("svg")!);
    return [
        bar.right - outer.right,
        outer.top - bar.top,
        outer.width,
        outer.height,
        icon.width,
        icon.height,
        icon.left - outer.left,
        icon.top - outer.top,
    ];
}

function text(element: Element): object {
    const style = getComputedStyle(element);
    return { family: style.fontFamily, size: style.fontSize, weight: style.fontWeight };
}

describe("document viewer's top bar", () => {
    beforeAll(async () => {
        removeInter = await loadInter();
        // The package's emoji dependency reads Node's `process`, which only the package's own tests polyfill
        Object.assign(globalThis, { process: { env: {} } });
        const sharedComponents = await import("@element-hq/web-shared-components");
        ({ DocumentLightboxView, MockViewModel } = sharedComponents);
        sharedComponents.registerTranslations("en", sharedStrings);
        stylesheet = document.createElement("style");
        stylesheet.textContent = `
            @layer compound-tokens, compound-web, shared-components, app-web;
            @layer compound-tokens {
                ${focusRing} ${compoundBase} ${compoundSemantic}
                ${compoundLightTheme} ${compoundLightSemantic} ${compoundDarkTheme} ${compoundDarkSemantic}
            }
            @layer compound-web { ${compoundStyles} }
            @layer shared-components { ${telementTokens} }
            ${sharedComponentsStyles}
            @layer app-web { ${toBrowserCss(imageViewStyles, fontSizes, lightTheme)} }
        `;
        document.head.append(stylesheet);
    });

    afterAll(() => {
        stylesheet.remove();
        removeInter();
    });

    afterEach(() => {
        root?.unmount();
        root = undefined;
        document.body.innerHTML = "";
    });

    it("is the picture viewer's bar: as tall, on the same dark canvas", () => {
        const viewers = renderViewers();
        const imageBar = viewers.image.firstElementChild!;
        const documentBar = viewers.document.firstElementChild!;

        expect(box(documentBar).height).toBe(box(imageBar).height);
        expect(box(documentBar).height).toBe(68);
        expect(getComputedStyle(documentBar).backgroundColor).toBe(getComputedStyle(imageBar).backgroundColor);
    });

    it("puts its buttons where the picture viewer does, with their icons as large", () => {
        const viewers = renderViewers();

        for (const label of ["Zoom out", "Zoom in", "Save as…", "Options", "Close"]) {
            expect([label, ...buttonGeometry(viewers.document, label)]).toEqual([
                label,
                ...buttonGeometry(viewers.image, label),
            ]);
        }
    });

    it("puts the sender where the picture viewer does, in the same type", () => {
        const viewers = renderViewers();
        const imageAvatar = box(viewers.image.querySelector(".mx_ImageView_info_wrapper > span")!);
        const imageName = viewers.image.querySelector(".mx_ImageView_info_sender")!;
        const documentName = [...viewers.document.querySelectorAll("span")].find(
            (span) => span.textContent === "Alice",
        )!;
        const documentAvatar = box(viewers.document.querySelector("[role=img]")!);

        expect(documentAvatar.left - box(viewers.document).left).toBe(imageAvatar.left - box(viewers.image).left);
        expect([documentAvatar.width, documentAvatar.height]).toEqual([imageAvatar.width, imageAvatar.height]);
        expect(box(documentName).left - documentAvatar.right).toBe(box(imageName).left - imageAvatar.right);
        expect(text(documentName)).toEqual(text(imageName));
    });

    it("centers the file's name in the bar in the picture viewer's size", () => {
        const viewers = renderViewers();
        const imageTitle = viewers.image.querySelector(".mx_ImageView_title")!;
        const documentTitle = [...viewers.document.querySelectorAll("div")].find(
            (element) => element.textContent === "report.pdf (64.8 KB)" && element.children.length === 0,
        )!;
        const center = (element: Element): number => box(element).left + box(element).width / 2;

        expect(center(documentTitle)).toBeCloseTo(
            center(imageTitle) - box(viewers.image).left + box(viewers.document).left,
            0,
        );
        expect(getComputedStyle(documentTitle).fontSize).toBe(getComputedStyle(imageTitle).fontSize);
        expect(getComputedStyle(documentTitle).textAlign).toBe("center");
    });

    it("opens with the focus on its first control, the sender's avatar, as the picture viewer does", async () => {
        const container = window.document.createElement("div");
        window.document.body.append(container);
        const vm = Object.assign(
            new MockViewModel<DocumentLightboxViewSnapshot>({ ...snapshot, canViewSender: true }),
            actions,
        );
        root = createRoot(container);
        // In the focus lock that DocumentLightboxDialog puts it in. Its unit tests run in happy-dom, which doesn't match
        // the `button:enabled` the lock looks for, so only a browser shows the avatar, a plain button, taking the focus.
        flushSync(() =>
            root!.render(
                h(TooltipProvider, null, h(FocusLock, { returnFocus: true }, h(DocumentLightboxView, { vm }))),
            ),
        );

        await expect.poll(() => document.activeElement?.getAttribute("aria-label")).toBe("View profile");
    });

    it.each([
        ["the file's name", "report.pdf (64.8 KB)"],
        ["the sender's name", "Alice"],
    ])("keeps the focus in its lock when %s is clicked, so Escape still closes it", async (_target, text) => {
        const onClose = vi.fn<() => void>();
        const viewer = await renderInFocusLock(onClose);

        await userEvent.click(textElement(viewer, text));
        expect(viewer.contains(document.activeElement)).toBe(true);
        await userEvent.keyboard("{Escape}");

        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("draws no focus ring around itself in the app's styles when a key is pressed after a click on the sender's name", async () => {
        const viewer = await renderInFocusLock();

        await userEvent.click(textElement(viewer, "Alice"));
        await userEvent.keyboard("{ArrowDown}");

        expect(viewer).toHaveFocus();
        expect(viewer.matches(":focus-visible")).toBe(true);
        expect(getComputedStyle(viewer).outlineStyle).toBe("none");

        // Its controls still show the app's ring
        await userEvent.tab();
        expect(viewer).toContainElement(document.activeElement as HTMLElement);
        expect(document.activeElement).not.toBe(viewer);
        expect(getComputedStyle(document.activeElement!).outlineStyle).toBe("solid");
    });
});
