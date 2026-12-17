/*
Copyright 2026 Element Creations Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE in the repository root for full details.
*/

import React from "react";
import userEvent from "@testing-library/user-event";
import type { CDPSession } from "@vitest/browser-playwright";
import { cdp } from "vitest/browser";
import { render, screen } from "@test-utils";
import { describe, expect, it, vi } from "vitest";
// Quote lines and code blocks take their colors and radii from Compound's tokens and Telement's radius tokens
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "@vector-im/compound-web/dist/style.css";
import "../../../telement/tokens.css";

import { MarkdownViewerView, type MarkdownViewerViewProps } from "./MarkdownViewerView";
import styles from "./MarkdownViewerView.module.css";
import shellStyles from "../DocumentViewerView/DocumentViewerView.module.css";
import { I18nApi } from "../../../core/i18n/I18nApi";
import { I18nContext } from "../../../core/i18n/i18nContext";
import { compositeColor, contrastOver, tokenColor } from "../../../test/utils/styles";

const defaultProps: MarkdownViewerViewProps = {
    status: "loading",
    html: "",
};

const renderView = (props: Partial<MarkdownViewerViewProps> = {}): ReturnType<typeof render> =>
    render(<MarkdownViewerView {...defaultProps} {...props} />, {
        wrapper: ({ children }) => <I18nContext.Provider value={new I18nApi()}>{children}</I18nContext.Provider>,
    });

/** Renders a ready document in a box of the given width, as the viewer sits in the window. */
const renderInBox = (html: string, width = 480): ReturnType<typeof render> =>
    render(
        <div style={{ position: "relative", width, height: 320 }}>
            <MarkdownViewerView {...defaultProps} status="ready" html={html} />
        </div>,
    );

describe("MarkdownViewerView", () => {
    it("builds on the shared document viewer shell", () => {
        renderView({ status: "ready", html: "<p>Hi</p>" });

        expect(screen.getByTestId("document-viewer")).toHaveClass(shellStyles.viewer);
        expect(screen.getByTestId("markdown-content")).toHaveClass(styles.content);
    });

    it("adds a host class to the shell without replacing its own", () => {
        renderView({ className: "mx_HostViewer" });

        const viewer = screen.getByTestId("document-viewer");
        expect(viewer).toHaveClass("mx_HostViewer");
        expect(viewer).toHaveClass(shellStyles.viewer);
    });

    it("shows the loading state without any document", () => {
        renderView({ status: "loading" });

        expect(screen.getByRole("status")).toHaveTextContent("Loading document…");
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(screen.queryByTestId("markdown-content")).not.toBeInTheDocument();
    });

    it("shows the error state without any document", () => {
        renderView({ status: "error", html: "<p>stale</p>" });

        expect(screen.getByRole("alert")).toHaveTextContent("Unable to load this file.");
        expect(screen.queryByTestId("markdown-content")).not.toBeInTheDocument();
    });

    it("shows the rendered document once it is ready", () => {
        renderView({ status: "ready", html: "<h1>Title</h1><p>Body</p>" });

        expect(screen.getByRole("heading", { name: "Title" })).toBeInTheDocument();
        expect(screen.getByText("Body")).toBeInTheDocument();
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it.each([
        ["left-to-right", "A quote", "Left", "Right"],
        ["right-to-left", "ציטוט", "Right", "Left"],
    ] as const)("puts the quote bar at the start of %s text", (_, text, start, end) => {
        renderView({ status: "ready", html: `<blockquote><p>${text}</p></blockquote>` });

        const blockquote = screen.getByText(text).closest("blockquote")!;
        const quote = getComputedStyle(blockquote);
        const bar = getComputedStyle(blockquote, "::before");
        expect(bar[`border${start}Width`]).toBe("2px");
        expect(bar.getPropertyValue(start.toLowerCase())).toBe("0px");
        expect(quote[`padding${start}`]).toBe("12px");
        expect(bar[`border${end}Width`]).toBe("0px");
        expect(quote[`padding${end}`]).toBe("0px");
    });

    it("forwards clicks within the document to the host", async () => {
        const user = userEvent.setup();
        const onContentClick = vi.fn((event: React.MouseEvent) => event.preventDefault());
        renderView({ status: "ready", html: '<p><a href="https://example.org/">A link</a></p>', onContentClick });

        await user.click(screen.getByRole("link", { name: "A link" }));

        expect(onContentClick).toHaveBeenCalledOnce();
    });

    it.each([
        ["in a column up to 720px wide in the middle of a wide window", 960, 120],
        ["16px from the edges of a narrow window", 351, 16],
    ])("lays the document out %s, 24px under the viewer's top bar", (_name, width, edge) => {
        renderInBox("<h1>Notes</h1><p>Read me first.</p>", width);
        const content = screen.getByTestId("markdown-content").getBoundingClientRect();
        const heading = screen.getByRole("heading", { name: "Notes" }).getBoundingClientRect();

        expect([heading.left - content.left, content.right - heading.right, heading.top - content.top]).toEqual([
            edge,
            edge,
            24,
        ]);
    });

    it("rounds a code block by 4px, like a code block in a message", () => {
        renderView({ status: "ready", html: "<p>Run this:</p><pre><code>pnpm install</code></pre>" });
        const block = screen.getByTestId("markdown-content").querySelector("pre")!;
        const style = getComputedStyle(block);

        expect([
            style.borderTopLeftRadius,
            style.borderTopRightRadius,
            style.borderBottomRightRadius,
            style.borderBottomLeftRadius,
        ]).toEqual(["4px", "4px", "4px", "4px"]);
    });

    it("writes links on gray, in a header cell, in a code block or on inline code, in the accent's step for gray", () => {
        renderInBox(
            '<table><tr><th><a href="#a">Name</a></th></tr><tr><td><a href="#b">Alice</a></td></tr></table>' +
                '<pre><code><a href="#c">pnpm i18n</a></code></pre>' +
                '<p>Run <a href="#d"><code>pnpm i18n</code></a></p>',
        );
        const content = screen.getByTestId("markdown-content");
        const canvas = tokenColor("--cpd-color-bg-canvas-default", content);
        const onGray = tokenColor("--tl-color-text-accent-on-gray", content);
        const link = (href: string): Element => content.querySelector(`a[href="${href}"]`)!;
        const grounds: [Element, Element][] = [
            [link("#a"), content.querySelector("th")!],
            [link("#c"), content.querySelector("pre")!],
            [link("#d").querySelector("code")!, link("#d").querySelector("code")!],
        ];

        // A link on the page keeps the page's accent
        expect(getComputedStyle(link("#b")).color).toBe(tokenColor("--cpd-color-text-link-external", content));
        for (const [text, ground] of grounds) {
            const color = getComputedStyle(text).color;
            expect(color).toBe(onGray);
            expect(
                contrastOver(color, compositeColor(canvas, getComputedStyle(ground).backgroundColor)),
            ).toBeGreaterThanOrEqual(4.5);
        }
    });

    describe("quotes", () => {
        const renderQuote = (html: string): HTMLElement[] => {
            renderInBox(html);
            return [...screen.getByTestId("markdown-content").querySelectorAll("blockquote")];
        };

        /** What `value`, such as a token or a system color, computes to inside `scope`. */
        const colorOf = (value: string, scope: Element): string => {
            const probe = document.createElement("div");
            probe.style.color = value;
            scope.append(probe);
            const color = getComputedStyle(probe).color;
            probe.remove();
            return color;
        };

        /** How far the quote's first paragraph starts from the quote's start edge. */
        const textInset = (quote: HTMLElement): number => {
            const box = quote.getBoundingClientRect();
            const text = quote.querySelector("p")!.getBoundingClientRect();
            return getComputedStyle(quote).direction === "rtl" ? box.right - text.right : text.left - box.left;
        };

        it("draws the line as a 2px pill along the whole quote, like a quote in a message", () => {
            const [quote] = renderQuote("<blockquote><p>Desks are numbered by team.</p></blockquote><p>Thanks!</p>");
            const line = getComputedStyle(quote, "::before");

            // A border on an empty box, rather than a background, which forced colors would paint over
            expect(line.position).toBe("absolute");
            expect(line.width).toBe("0px");
            expect(line.borderInlineStartStyle).toBe("solid");
            expect(line.borderInlineStartWidth).toBe("2px");
            expect(line.borderInlineStartColor).toBe(colorOf("var(--cpd-color-border-interactive-primary)", quote));
            expect([line.top, line.left]).toEqual(["0px", "0px"]);
            expect(parseFloat(line.height)).toBe(quote.getBoundingClientRect().height);
            const pill = getComputedStyle(document.documentElement).getPropertyValue("--tl-radius-control").trim();
            expect(pill).not.toBe("");
            expect([
                line.borderTopLeftRadius,
                line.borderTopRightRadius,
                line.borderBottomRightRadius,
                line.borderBottomLeftRadius,
            ]).toEqual([pill, pill, pill, pill]);
            expect(getComputedStyle(quote).borderLeftStyle).toBe("none");
            expect(textInset(quote)).toBe(12);
        });

        it("keeps the 12px space under a quote", () => {
            const [quote] = renderQuote("<blockquote><p>Desks are numbered by team.</p></blockquote><p>Thanks!</p>");

            expect(getComputedStyle(quote).marginBottom).toBe("12px");
            expect(getComputedStyle(quote).paddingBlock).toBe("0px");
        });

        it("draws one line per level of a nested quote", () => {
            const [outer, inner] = renderQuote(
                "<blockquote><p>Did you see the plan?</p><blockquote><p>The fifth floor is ready.</p></blockquote></blockquote>",
            );

            expect(inner.getBoundingClientRect().left - outer.getBoundingClientRect().left).toBe(12);
            expect(getComputedStyle(inner, "::before").left).toBe("0px");
            expect(textInset(inner)).toBe(12);
        });

        it("keeps the line in forced colors", async () => {
            const [quote] = renderQuote("<blockquote><p>Desks are numbered by team.</p></blockquote>");
            const session = cdp() as CDPSession;
            await session.send("Emulation.setEmulatedMedia", {
                features: [{ name: "forced-colors", value: "active" }],
            });

            try {
                expect(matchMedia("(forced-colors: active)").matches).toBe(true);
                const line = getComputedStyle(quote, "::before");
                expect(line.borderInlineStartWidth).toBe("2px");
                expect(line.borderInlineStartColor).toBe(colorOf("CanvasText", quote));
            } finally {
                await session.send("Emulation.setEmulatedMedia", { features: [] });
            }
        });
    });
});
