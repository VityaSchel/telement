/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { composeStories } from "@storybook/react-vite";
import { fireEvent, render, screen } from "@test-utils";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
// The layout assertions need the real spacing tokens, Compound's button styles and Telement's control size.
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "@vector-im/compound-web/dist/style.css";
import "../../tokens.css";

import { MockViewModel } from "../../../core/viewmodel/MockViewModel";
import * as stories from "./DocumentLightboxView.stories";
import { loadAvatarPhotos } from "../../core/Avatar/loadAvatarPhotos";
import avatarImage from "../../../../static/profile-pics/profile1.png";
import {
    DocumentLightboxView,
    type DocumentLightboxViewActions,
    type DocumentLightboxViewSnapshot,
} from "./DocumentLightboxView";

const { Pdf, Markdown, FromModule } = composeStories(stories);

const DATE = "Thu, Nov 26, 2026, 10:05 AM";

const snapshot: DocumentLightboxViewSnapshot = {
    senderName: "Alice",
    senderId: "@alice:example.org",
    canViewSender: true,
    dateLabel: DATE,
    dateHref: "https://matrix.to/#/!room:example.org/$event",
    title: "report.pdf (64.8 KB)",
    pageCount: 12,
    currentPage: 3,
    pageInput: "3",
    canZoom: true,
    canSave: true,
    saving: false,
    hasOptions: true,
    optionsOpen: false,
    highContrast: false,
};

function createActions() {
    return {
        onClose: vi.fn<() => void>(),
        onSaveClick: vi.fn<() => void>(),
        onOptionsClick: vi.fn<(button: HTMLElement) => void>(),
        onSenderClick: vi.fn<() => void>(),
        // The view model shows the message in Telement instead of following the link.
        onDateClick: vi.fn((event: React.MouseEvent<HTMLAnchorElement>) => event.preventDefault()),
        zoomIn: vi.fn<() => void>(),
        zoomOut: vi.fn<() => void>(),
        onPageInputChange: vi.fn<(value: string) => void>(),
        onPageInputBlur: vi.fn<() => void>(),
        onPageInputCancel: vi.fn<() => void>(),
        onPageSubmit: vi.fn<() => void>(),
    } satisfies DocumentLightboxViewActions;
}

function renderView(
    overrides: Partial<DocumentLightboxViewSnapshot> = {},
    { width = 960, height = 560, dir = "ltr" } = {},
): ReturnType<typeof createActions> {
    const actions = createActions();
    const vm = Object.assign(new MockViewModel<DocumentLightboxViewSnapshot>({ ...snapshot, ...overrides }), actions);
    render(
        <div dir={dir} style={{ width: `${width}px`, height: `${height}px` }}>
            <DocumentLightboxView vm={vm}>
                <div data-testid="document">The document</div>
            </DocumentLightboxView>
        </div>,
    );
    return actions;
}

function box(element: Element): DOMRect {
    return element.getBoundingClientRect();
}

function topBar(): HTMLElement {
    return screen.getByRole("dialog").firstElementChild as HTMLElement;
}

describe("DocumentLightboxView", () => {
    // Avatars show their letter until their photo has loaded, so the snapshots load the photos first
    beforeAll(() => loadAvatarPhotos(avatarImage));

    it.each([
        ["PDF", Pdf],
        ["Markdown", Markdown],
        ["module's file", FromModule],
    ])("matches snapshot for the %s story", (_name, Story) => {
        const { container } = render(<Story />);
        expect(container).toMatchSnapshot();
    });

    it("is a dark dialog named by the file, with the sender, the date and the document under its top bar", () => {
        renderView();

        const dialog = screen.getByRole("dialog", { name: "report.pdf (64.8 KB)" });
        expect(dialog).toHaveClass("cpd-theme-dark");
        expect(dialog).toHaveAttribute("aria-modal", "true");
        expect(screen.getByText("Alice")).toBeInTheDocument();
        expect(screen.getByRole("link", { name: DATE })).toHaveAttribute(
            "href",
            "https://matrix.to/#/!room:example.org/$event",
        );
        // A kind, as Compound's links have, keeps the app's link color off the date
        expect(screen.getByRole("link", { name: DATE })).toHaveAttribute("data-kind");
        expect(box(screen.getByTestId("document")).top).toBe(box(topBar()).bottom);
    });

    it("uses the dark high contrast theme in high contrast mode", () => {
        renderView({ highContrast: true });

        expect(screen.getByRole("dialog")).toHaveClass("cpd-theme-dark-hc");
    });

    it("marks no control to receive focus, so that the host's focus lock moves it to the first one", () => {
        renderView();

        expect(screen.getByRole("dialog").querySelector("[data-autofocus]")).toBeNull();
    });

    it("wires the top bar's buttons", () => {
        const actions = renderView();

        fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
        fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
        fireEvent.click(screen.getByRole("button", { name: "Save as…" }));
        fireEvent.click(screen.getByRole("button", { name: "Options" }));
        fireEvent.click(screen.getByRole("button", { name: "Close" }));
        fireEvent.click(screen.getByRole("link", { name: DATE }));
        fireEvent.click(screen.getByRole("button", { name: "View profile" }));

        expect(actions.zoomOut).toHaveBeenCalledTimes(1);
        expect(actions.zoomIn).toHaveBeenCalledTimes(1);
        expect(actions.onSaveClick).toHaveBeenCalledTimes(1);
        expect(actions.onOptionsClick).toHaveBeenCalledWith(screen.getByRole("button", { name: "Options" }));
        expect(actions.onClose).toHaveBeenCalledTimes(1);
        expect(actions.onDateClick).toHaveBeenCalledTimes(1);
        expect(actions.onSenderClick).toHaveBeenCalledTimes(1);
    });

    it("marks the options button while its menu is open", () => {
        renderView({ optionsOpen: true });

        const options = screen.getByRole("button", { name: "Options" });
        expect(options).toHaveAttribute("aria-haspopup", "menu");
        expect(options).toHaveAttribute("aria-expanded", "true");
    });

    it("disables saving while the file is being saved", () => {
        renderView({ saving: true });
        expect(screen.getByRole("button", { name: "Save as…" })).toBeDisabled();
    });

    it("shows no page field, zoom, save or options when the document and the file have none", () => {
        renderView({ pageCount: 0, canZoom: false, canSave: false, hasOptions: false });

        expect(screen.queryByRole("group")).toBeNull();
        expect(screen.queryByRole("button", { name: "Zoom in" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Save as…" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Options" })).toBeNull();
        expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
    });

    it("shows no sender for a file without a message, and keeps its title in the middle", () => {
        renderView({ senderName: undefined, senderId: undefined, dateLabel: undefined, hasOptions: false });

        expect(screen.queryByRole("button", { name: "View profile" })).toBeNull();
        expect(screen.queryByRole("link")).toBeNull();
        const bar = box(topBar());
        const title = box(screen.getByText("report.pdf (64.8 KB)"));
        expect(title.left + title.width / 2).toBeCloseTo(bar.left + bar.width / 2, 0);
    });

    describe("page field", () => {
        it("shows the page at the top of the view out of the document's pages", () => {
            renderView();

            expect(screen.getByRole("group", { name: "Page 3 of 12" })).toBeInTheDocument();
            expect(screen.getByRole("textbox", { name: "Page number" })).toHaveValue("3");
            expect(screen.getByTestId("pdf-page-total")).toHaveTextContent("12");
        });

        it("hands what is typed, blur and Enter to the view model", async () => {
            const actions = renderView();
            const input = screen.getByRole("textbox", { name: "Page number" });

            await userEvent.click(input);
            fireEvent.change(input, { target: { value: "7" } });
            await userEvent.keyboard("{Enter}");
            fireEvent.blur(input);

            expect(actions.onPageInputChange).toHaveBeenCalledWith("7");
            expect(actions.onPageSubmit).toHaveBeenCalledTimes(1);
            expect(actions.onPageInputBlur).toHaveBeenCalled();
        });

        it("abandons a typed page on Escape and keeps the viewer open", () => {
            const actions = renderView({ pageInput: "40" });

            fireEvent.keyDown(screen.getByRole("textbox", { name: "Page number" }), { key: "Escape" });

            expect(actions.onPageInputCancel).toHaveBeenCalledTimes(1);
            expect(actions.onClose).not.toHaveBeenCalled();
        });

        it("closes the viewer on Escape when no other page is typed", () => {
            const actions = renderView();

            fireEvent.keyDown(screen.getByRole("textbox", { name: "Page number" }), { key: "Escape" });

            expect(actions.onClose).toHaveBeenCalledTimes(1);
            expect(actions.onPageInputCancel).not.toHaveBeenCalled();
        });
    });

    describe("keyboard", () => {
        it.each(["Close", "Zoom in", "Save as…"])("closes on Escape with focus on %s", (name) => {
            const actions = renderView();

            fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Escape" });

            expect(actions.onClose).toHaveBeenCalledTimes(1);
        });

        it("closes on Escape from inside the document", () => {
            const actions = renderView();

            fireEvent.keyDown(screen.getByTestId("document"), { key: "Escape" });

            expect(actions.onClose).toHaveBeenCalledTimes(1);
        });

        it.each([
            ["the file's name", "report.pdf (64.8 KB)"],
            ["the sender's name", "Alice"],
            ["the document", "The document"],
        ])("keeps the focus in the viewer when %s is clicked, so Escape still closes it", async (_name, text) => {
            const actions = renderView();

            await userEvent.click(screen.getByText(text));
            expect(screen.getByRole("dialog")).toContainElement(document.activeElement as HTMLElement);
            await userEvent.keyboard("{Escape}");

            expect(actions.onClose).toHaveBeenCalledTimes(1);
        });

        it("draws no focus ring around the viewer when a key is pressed after a click on the sender's name", async () => {
            renderView();
            const viewer = screen.getByRole("dialog");

            await userEvent.click(screen.getByText("Alice"));
            await userEvent.keyboard("{ArrowDown}");

            expect(viewer).toHaveFocus();
            expect(viewer.matches(":focus-visible")).toBe(true);
            expect(getComputedStyle(viewer).outlineStyle).toBe("none");

            // Its controls still show their ring
            await userEvent.tab();
            expect(viewer).toContainElement(document.activeElement as HTMLElement);
            expect(document.activeElement).not.toBe(viewer);
            expect(getComputedStyle(document.activeElement!).outlineStyle).not.toBe("none");
        });

        it.each([
            ["Ctrl+S", { ctrlKey: true }],
            ["Cmd+S", { metaKey: true }],
        ])("saves the file on %s, instead of the browser saving the page", (_name, modifier) => {
            const actions = renderView();

            const event = new KeyboardEvent("keydown", { key: "s", bubbles: true, cancelable: true, ...modifier });
            screen.getByTestId("document").dispatchEvent(event);

            expect(actions.onSaveClick).toHaveBeenCalledTimes(1);
            expect(event.defaultPrevented).toBe(true);
        });

        it.each<[string, Partial<DocumentLightboxViewSnapshot>]>([
            ["may not be saved", { canSave: false }],
            ["is being saved", { saving: true }],
        ])("doesn't save on Ctrl+S when the file %s, nor lets the browser save the page", (_name, overrides) => {
            const actions = renderView(overrides);

            const event = new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true, cancelable: true });
            screen.getByTestId("document").dispatchEvent(event);

            expect(actions.onSaveClick).not.toHaveBeenCalled();
            expect(event.defaultPrevented).toBe(true);
        });
    });

    describe("top bar", () => {
        it.each([
            ["wide", 960],
            ["narrow", 720],
        ])(
            "is the picture viewer's on a %s screen: 68px, the sender 16px in, 36px buttons 12px apart and 16px in",
            (_name, width) => {
                renderView({}, { width });

                const dialog = box(screen.getByRole("dialog"));
                const close = screen.getByRole("button", { name: "Close" });
                expect(box(topBar()).height).toBe(68);
                expect(box(screen.getByRole("button", { name: "View profile" })).left - dialog.left).toBe(16);
                expect([dialog.right - box(close).right, box(close).top - dialog.top]).toEqual([16, 16]);
                expect(box(close).left - box(screen.getByRole("button", { name: "Options" })).right).toBe(12);
                for (const name of ["Zoom out", "Zoom in", "Save as…", "Close"]) {
                    const button = screen.getByRole("button", { name });
                    const icon = box(button.querySelector("svg")!);
                    expect([box(button).width, box(button).height, icon.width, icon.height]).toEqual([36, 36, 24, 24]);
                    expect([icon.left - box(button).left, icon.top - box(button).top]).toEqual([6, 6]);
                }
                // The picture viewer draws its thinner overflow glyph larger
                const options = screen.getByRole("button", { name: "Options" });
                expect(box(options.querySelector("svg")!).width).toBe(28);
            },
        );

        it("gives the page field the buttons' 36px height, centred on the bar", () => {
            renderView();

            const input = box(screen.getByRole("textbox", { name: "Page number" }));
            const close = box(screen.getByRole("button", { name: "Close" }));
            expect([input.height, input.top]).toEqual([36, close.top]);
        });

        it("doesn't fade in with reduced motion, which the tests' browser asks for", () => {
            renderView();

            expect(matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(true);
            expect(getComputedStyle(topBar()).animationName).toBe("none");
        });

        it("mirrors its insets in a right-to-left layout", () => {
            renderView({}, { dir: "rtl" });

            const dialog = box(screen.getByRole("dialog"));
            expect(box(screen.getByRole("button", { name: "Close" })).left - dialog.left).toBe(16);
            expect(dialog.right - box(screen.getByRole("button", { name: "View profile" })).right).toBe(16);
        });
    });
});
