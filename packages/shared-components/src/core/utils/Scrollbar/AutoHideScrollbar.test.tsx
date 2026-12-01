/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React from "react";
import { fireEvent, render, screen, waitFor } from "@test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { AutoHideScrollbar } from "./AutoHideScrollbar";

class RefUpdateProbe extends React.Component<any, { armed: boolean }> {
    public state = { armed: false };

    public wrappedRefCalls = 0;

    private readonly wrappedRef = (node: HTMLDivElement | null): void => {
        this.wrappedRefCalls += 1;

        if (node && !this.state.armed) {
            this.setState({ armed: true });
        }
    };

    public render(): React.ReactNode {
        return (
            <>
                <AutoHideScrollbar data-testid="scrollbar" wrappedRef={this.wrappedRef}>
                    <div>Item 1</div>
                </AutoHideScrollbar>
                <div data-testid="status">{this.state.armed ? "armed" : "idle"}</div>
            </>
        );
    }
}

describe("AutoHideScrollbar", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("renders children with the default scrollbar props", () => {
        render(
            <AutoHideScrollbar data-testid="scrollbar">
                <div>Item 1</div>
            </AutoHideScrollbar>,
        );

        const scrollbar = screen.getByTestId("scrollbar");

        expect(scrollbar).toHaveAttribute("tabindex", "-1");
        expect(scrollbar.className).toContain("scrollbar");
        expect(screen.getByText("Item 1")).toBeInTheDocument();
    });

    it("forwards props to the requested element", () => {
        render(
            <AutoHideScrollbar as="section" aria-label="Scrollable content" data-testid="scrollbar">
                <div>Item 1</div>
            </AutoHideScrollbar>,
        );

        const scrollbar = screen.getByTestId("scrollbar");

        expect(scrollbar.tagName).toBe("SECTION");
        expect(scrollbar).toHaveAttribute("aria-label", "Scrollable content");
    });

    it("attaches the scroll listener and reports the scroll container ref", async () => {
        const onScroll = vi.fn<(event: Event) => void>();
        const wrappedRef = vi.fn<(ref: HTMLDivElement | null) => void>();
        const addEventListenerSpy = vi.spyOn(HTMLElement.prototype, "addEventListener");
        const removeEventListenerSpy = vi.spyOn(HTMLElement.prototype, "removeEventListener");

        const { unmount } = render(
            <AutoHideScrollbar data-testid="scrollbar" onScroll={onScroll} wrappedRef={wrappedRef}>
                <div style={{ height: 1000 }}>Scrollable content</div>
            </AutoHideScrollbar>,
        );

        const scrollbar = screen.getByTestId("scrollbar");

        await waitFor(() => expect(wrappedRef).toHaveBeenCalledWith(scrollbar));
        expect(addEventListenerSpy).toHaveBeenCalledWith("scroll", onScroll, { passive: true });

        fireEvent.scroll(scrollbar);
        expect(onScroll).toHaveBeenCalledTimes(1);

        unmount();

        expect(removeEventListenerSpy).toHaveBeenCalledWith("scroll", onScroll);
        expect(wrappedRef).toHaveBeenLastCalledWith(null);

        fireEvent.scroll(scrollbar);
        expect(onScroll).toHaveBeenCalledTimes(1);
    });

    it("provides wrappedRef before parent componentDidMount runs", () => {
        const calls: Array<string> = [];

        class TimingProbe extends React.Component {
            private scrollNode: HTMLDivElement | null = null;

            public componentDidMount(): void {
                calls.push("parent-did-mount");
                expect(this.scrollNode).not.toBeNull();
            }

            public render(): React.ReactNode {
                return (
                    <AutoHideScrollbar
                        data-testid="scrollbar"
                        wrappedRef={(node) => {
                            calls.push(node ? "wrapped-ref" : "wrapped-ref-null");
                            this.scrollNode = node;
                        }}
                    >
                        <div>Item 1</div>
                    </AutoHideScrollbar>
                );
            }
        }

        render(<TimingProbe />);

        expect(calls).toEqual(["wrapped-ref", "parent-did-mount"]);
        expect(screen.getByTestId("scrollbar")).toBeInTheDocument();
    });

    it("does not re-enter wrappedRef when the parent rerenders from the callback", async () => {
        const probeRef = React.createRef<RefUpdateProbe>();

        render(<RefUpdateProbe ref={probeRef} />);

        await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("armed"));
        expect(probeRef.current?.wrappedRefCalls).toBe(1);
        expect(screen.getByTestId("scrollbar")).toBeInTheDocument();
    });

    it("draws no focus ring around itself when a key is pressed after a click on its content", async () => {
        render(
            <AutoHideScrollbar data-testid="scrollbar">
                <p>Item 1</p>
                <button type="button">Open</button>
            </AutoHideScrollbar>,
        );
        const scrollbar = screen.getByTestId("scrollbar");

        await userEvent.click(screen.getByText("Item 1"));
        await userEvent.keyboard("{ArrowDown}");

        expect(scrollbar).toHaveFocus();
        expect(scrollbar.matches(":focus-visible")).toBe(true);
        expect(getComputedStyle(scrollbar).outlineStyle).toBe("none");

        // Its controls still show their ring
        await userEvent.tab();
        const button = screen.getByRole("button", { name: "Open" });
        expect(button).toHaveFocus();
        expect(getComputedStyle(button).outlineStyle).not.toBe("none");
    });

    it("keeps its focus ring when it is in the tab order", async () => {
        render(
            <AutoHideScrollbar data-testid="scrollbar" tabIndex={0}>
                <p>Item 1</p>
            </AutoHideScrollbar>,
        );
        const scrollbar = screen.getByTestId("scrollbar");

        await userEvent.tab();

        expect(scrollbar).toHaveFocus();
        expect(getComputedStyle(scrollbar).outlineStyle).not.toBe("none");
    });
});
