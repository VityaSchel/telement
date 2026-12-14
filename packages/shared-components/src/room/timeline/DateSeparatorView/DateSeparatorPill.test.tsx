/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "@vector-im/compound-web/dist/style.css";
import "../../../telement/tokens.css";
import React from "react";
import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@test-utils";
import { describe, it, expect } from "vitest";
import { userEvent } from "vitest/browser";

import * as stories from "./DateSeparatorView.stories";
import { loadInter } from "../../../test/utils/fonts";

const { Default, WithJumpToDatePicker, LongLocalizedLabel } = composeStories(stories);

/** The boxes of the element's text, one per line. */
function textLines(element: Element): DOMRect[] {
    const range = document.createRange();
    range.selectNodeContents(element);
    return [...range.getClientRects()];
}

const middle = (box: DOMRect): number => box.top + box.height / 2;

describe("Date separator pill", () => {
    it("sets the date in small medium-weight text, 8px from the pill's ends and centered to the half pixel", async () => {
        await loadInter(500);
        render(<Default />);

        const label = screen.getByText("Today");
        const pill = label.parentElement!.getBoundingClientRect();
        const [text] = textLines(label);
        expect(getComputedStyle(label).fontSize).toBe("13px");
        expect(getComputedStyle(label).fontWeight).toBe("500");
        expect(text.left - pill.left).toBeCloseTo(8, 1);
        expect(pill.right - text.right).toBeCloseTo(8, 1);
        expect(Math.abs(middle(text) - middle(pill))).toBeLessThanOrEqual(0.25);
    });

    it("makes the pill the jump-to-date menu's trigger, its chevron 4px from the pill's end and on the middle of the date's lowercase letters", async () => {
        await loadInter(500);
        render(<WithJumpToDatePicker />);

        const trigger = screen.getByRole("button", { name: "Scroll to date" });
        const pill = trigger.getBoundingClientRect();
        const chevron = trigger.querySelector("svg")!.getBoundingClientRect();
        const label = screen.getByText("Today");
        const [text] = textLines(label);
        // A box with no height on the date's baseline, and one as tall as its lowercase letters
        label.insertAdjacentHTML("beforeend", '<span style="display: inline-block; width: 0; height: 0"></span>');
        const baseline = label.lastElementChild!.getBoundingClientRect().top;
        label.insertAdjacentHTML("beforeend", '<span style="position: absolute; height: 1ex"></span>');
        const xHeight = label.lastElementChild!.getBoundingClientRect().height;
        expect(pill.height).toBe(24);
        expect(parseFloat(getComputedStyle(trigger).borderTopLeftRadius)).toBeGreaterThanOrEqual(12);
        expect(chevron.height).toBe(16);
        expect(Math.abs(middle(chevron) - (baseline - xHeight / 2))).toBeLessThanOrEqual(0.5);
        expect(pill.right - chevron.right).toBe(4);
        expect(text.left - pill.left).toBeCloseTo(8, 1);
        expect(Math.abs(middle(text) - middle(pill))).toBeLessThanOrEqual(0.25);

        await userEvent.click(trigger);
        await expect(screen.findByTestId("jump-to-date-last-week")).resolves.toBeInTheDocument();
    });

    it("wraps a long date inside the pill rather than past the timeline's edge", async () => {
        await loadInter(500);
        render(
            <div style={{ width: "320px" }}>
                <LongLocalizedLabel />
            </div>,
        );

        const label = screen.getByRole("heading", { hidden: true });
        const pill = label.parentElement!.getBoundingClientRect();
        const row = screen.getByRole("separator").getBoundingClientRect();
        const lines = textLines(label);
        expect(new Set(lines.map((line) => line.top)).size).toBeGreaterThan(1);
        expect(pill.left).toBeGreaterThanOrEqual(row.left);
        expect(pill.right).toBeLessThanOrEqual(row.right);
        for (const line of lines) {
            expect(line.left - pill.left).toBeGreaterThanOrEqual(8 - 0.01);
            expect(pill.right - line.right).toBeGreaterThanOrEqual(8 - 0.01);
        }
        expect(lines[0].top - pill.top).toBeCloseTo(4, 0);
        expect(pill.bottom - lines[lines.length - 1].bottom).toBeCloseTo(4, 0);
    });

    it("rounds a wrapped date as much as a one-line pill, so it becomes a rounded box rather than a stadium", () => {
        render(
            <div style={{ width: "320px" }}>
                <LongLocalizedLabel />
            </div>,
        );

        const pill = screen.getByRole("heading", { hidden: true }).parentElement!;
        expect(pill.getBoundingClientRect().height).toBeGreaterThan(24);
        expect(getComputedStyle(pill).borderTopLeftRadius).toBe("12px");
    });
});
