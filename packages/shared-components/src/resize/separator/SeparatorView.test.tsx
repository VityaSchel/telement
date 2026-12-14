/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React from "react";
import { render, screen } from "@test-utils";
import { composeStories } from "@storybook/react-vite";
import { describe, it, expect, onTestFinished, vi } from "vitest";
import { userEvent } from "vitest/browser";

import * as stories from "./SeparatorView.stories";
import styles from "./SeparatorView.module.css";
import { BaseViewModel } from "../../core/viewmodel";
import { ResizableGroup, Panel, type ResizerViewSnapshot, SeparatorView, type SeparatorViewActions } from "..";

const { Default, LeftPanelExpanded, KeyboardFocused, HoverWhenCollapsed, HoverWhenExpanded } = composeStories(stories);

class MockViewModel extends BaseViewModel<ResizerViewSnapshot, unknown> implements SeparatorViewActions {
    public constructor(snapshot: ResizerViewSnapshot) {
        super(undefined, snapshot);
    }
    public onPointerUp: () => void = vi.fn();
    public onPointerMove: () => void = vi.fn();
    public onPointerDown: () => void = vi.fn();
    public onDoubleClick: () => void = vi.fn();
}

function renderPanel(initialSnapshot?: Partial<ResizerViewSnapshot>): MockViewModel {
    const snapshot = { isCollapsed: true, isFocusedViaKeyboard: false, initialSize: 20, ...initialSnapshot };
    const vm = new MockViewModel(snapshot);
    render(
        <ResizableGroup>
            <Panel>Left</Panel>
            <SeparatorView vm={vm} />
            <Panel>Test</Panel>
        </ResizableGroup>,
    );
    return vm;
}

describe("<SeparatorView />", () => {
    it("renders Default story", () => {
        const { container } = render(<Default />);
        expect(container).toMatchSnapshot();
    });

    it("renders LeftPanelExpanded story", () => {
        const { container } = render(<LeftPanelExpanded />);
        expect(container).toMatchSnapshot();
    });

    it("renders KeyboardFocused story", () => {
        const { container } = render(<KeyboardFocused />);
        expect(container).toMatchSnapshot();
    });

    it("renders HoverWhenCollapsed story", () => {
        const { container } = render(<HoverWhenCollapsed />);
        expect(container).toMatchSnapshot();
    });

    it("renders HoverWhenExpanded story", () => {
        const { container } = render(<HoverWhenExpanded />);
        expect(container).toMatchSnapshot();
    });

    it("should call onPointerDown and onPointerUp on pointer events", async () => {
        const vm = renderPanel();
        const separator = screen.getByRole("separator");
        await userEvent.click(separator);
        expect(vm.onPointerDown).toHaveBeenCalledOnce();
        expect(vm.onPointerUp).toHaveBeenCalledOnce();
    });

    it("covers the whole window with the resize cursor while it is dragged", () => {
        renderPanel({ isCollapsed: false });
        const separator = screen.getByRole("separator");
        const layer = (): CSSStyleDeclaration => getComputedStyle(separator, "::after");

        expect(layer().content).toBe("none");
        // The attribute the library sets on the separator while it is dragged
        separator.setAttribute("data-separator", "active");
        expect(layer().position).toBe("fixed");
        expect(layer().cursor).toBe("ew-resize");
        expect(document.elementFromPoint(window.innerWidth - 1, window.innerHeight - 1)).toBe(separator);
        expect(document.elementFromPoint(0, 0)).toBe(separator);
    });

    it("draws the line in the focus color when the keyboard focuses it, as its hover gray is under 3:1", async () => {
        // The focus color and the gray, which the file doesn't load Compound's tokens for, as they change the layout
        document.documentElement.style.setProperty("--cpd-color-border-focused", "rgb(20, 112, 181)");
        document.documentElement.style.setProperty("--cpd-color-border-interactive-secondary", "rgb(189, 196, 204)");
        onTestFinished(() => {
            document.documentElement.style.removeProperty("--cpd-color-border-focused");
            document.documentElement.style.removeProperty("--cpd-color-border-interactive-secondary");
        });
        renderPanel({ isCollapsed: false });
        const separator = screen.getByRole("separator");
        const line = separator.querySelector<HTMLElement>(`.${styles.activeSeparator}`)!;

        await userEvent.keyboard("{Shift}");
        separator.focus();
        expect(separator.matches(":focus-visible")).toBe(true);
        for (const animation of line.getAnimations()) animation.finish();
        const style = getComputedStyle(line);
        expect(style.borderRightWidth).toBe("2px");
        expect(style.borderRightColor).toBe("rgb(20, 112, 181)");
    });

    it("should call onDoubleClick on double click", async () => {
        const vm = renderPanel();
        const separator = screen.getByRole("separator");
        await userEvent.dblClick(separator);
        expect(vm.onDoubleClick).toHaveBeenCalledOnce();
    });
});
