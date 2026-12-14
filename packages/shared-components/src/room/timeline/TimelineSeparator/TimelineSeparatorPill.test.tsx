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

import * as stories from "./TimelineSeparator.stories";
import * as dateStories from "../DateSeparatorView/DateSeparatorView.stories";
import { textBox, tokenColor } from "../../../test/utils/styles";
import { loadInter } from "../../../test/utils/fonts";

const { WithLateEvent } = composeStories(stories);
const { Default: DateSeparator } = composeStories(dateStories);

const LATE = "Fri, Jan 9, 2026";

const middle = (box: DOMRect): number => box.top + box.height / 2;

describe("Timeline separator pill", () => {
    it("shows the late event's date in a pill centered on the timeline, without lines beside it", async () => {
        await loadInter(500);
        render(
            <div style={{ width: "600px" }}>
                <WithLateEvent />
            </div>,
        );

        const separator = screen.getByRole("separator", { name: "Late Event Separator" });
        expect(separator.querySelector("hr")).toBeNull();
        expect(getComputedStyle(separator).marginBlock).toBe("8px");

        const pill = screen.getByText(LATE);
        const box = pill.getBoundingClientRect();
        const row = separator.getBoundingClientRect();
        const text = textBox(pill);
        expect(box.height).toBe(24);
        expect(getComputedStyle(pill).borderTopLeftRadius).toBe("12px");
        expect(box.left - row.left).toBeCloseTo(row.right - box.right, 1);
        expect(getComputedStyle(pill).backgroundColor).toBe(tokenColor("--cpd-color-bg-badge-secondary"));
        expect(getComputedStyle(pill).color).toBe(tokenColor("--cpd-color-text-primary"));
        expect(getComputedStyle(pill).fontSize).toBe("13px");
        expect(getComputedStyle(pill).fontWeight).toBe("500");
        expect(text.left - box.left).toBeCloseTo(8, 1);
        expect(box.right - text.right).toBeCloseTo(8, 1);
        expect(Math.abs(middle(text) - middle(box))).toBeLessThanOrEqual(0.25);
    });

    it("draws the late event's pill as the date separator's", () => {
        render(
            <div style={{ width: "600px" }}>
                <DateSeparator />
                <WithLateEvent />
            </div>,
        );

        const date = screen.getByText("Today");
        const datePill = getComputedStyle(date.parentElement!);
        const latePill = getComputedStyle(screen.getByText(LATE));
        for (const property of [
            "height",
            "paddingTop",
            "paddingInlineStart",
            "borderTopLeftRadius",
            "backgroundColor",
        ] as const) {
            expect({ [property]: latePill[property] }).toEqual({ [property]: datePill[property] });
        }
        for (const property of ["color", "font", "letterSpacing"] as const) {
            expect({ [property]: latePill[property] }).toEqual({ [property]: getComputedStyle(date)[property] });
        }
    });
});
