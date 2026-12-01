/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { render, screen } from "@test-utils";
import { describe, expect, it } from "vitest";
// The style assertions need the real tokens and Compound's Link, whose look the link replaces
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "@vector-im/compound-web/dist/style.css";
import "../../tokens.css";

import { ExternalLink } from "./ExternalLink";

/** A sentence with a link that leaves the app, in a box `width` pixels wide, in the given weight. */
function renderSentence(
    width = 400,
    weight = "var(--cpd-font-weight-regular)",
): { link: HTMLElement; unmount: () => void } {
    const { unmount } = render(
        <p style={{ width, font: "var(--cpd-font-body-sm-regular)", fontWeight: weight }}>
            Send a sticker to <ExternalLink href="https://t.me/stickerszipbot">the sticker bot</ExternalLink> in
            Telegram.
        </p>,
    );
    return { link: screen.getByRole("link"), unmount };
}

/** Where each line of a node's text is drawn. */
function textLines(node: Node): DOMRect[] {
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()];
}

describe("ExternalLink", () => {
    it("opens in a new tab without telling the page where from, named by its text alone", () => {
        const { link } = renderSentence();

        expect(link).toHaveAccessibleName("the sticker bot");
        expect(link).toHaveAttribute("href", "https://t.me/stickerszipbot");
        expect(link).toHaveAttribute("target", "_blank");
        expect(link).toHaveAttribute("rel", "noreferrer noopener");
    });

    it("is underlined in the accent, in the weight and size of the sentence around it", () => {
        for (const [weight, expected] of [
            ["var(--cpd-font-weight-regular)", "400"],
            ["var(--cpd-font-weight-semibold)", "600"],
        ]) {
            const { link, unmount } = renderSentence(400, weight);
            const style = getComputedStyle(link);
            const sentence = getComputedStyle(link.parentElement!);
            const accent = document.createElement("span");
            accent.style.color = "var(--cpd-color-text-action-accent)";
            document.body.append(accent);

            expect([style.fontWeight, style.fontSize]).toEqual([expected, sentence.fontSize]);
            expect([style.color, style.textDecorationLine]).toEqual([getComputedStyle(accent).color, "underline"]);
            expect([style.display, style.paddingInlineStart, style.backgroundColor]).toEqual([
                "inline",
                "0px",
                "rgba(0, 0, 0, 0)",
            ]);
            accent.remove();
            unmount();
        }
    });

    it("ends with the external icon, on the line of its last word however the sentence wraps", () => {
        for (let width = 300; width >= 120; width -= 4) {
            const { link, unmount } = renderSentence(width);
            const icon = link.querySelector("svg")!;
            const lastLine = textLines(link.firstChild!).at(-1)!;
            const box = icon.getBoundingClientRect();

            expect(icon.closest("[aria-hidden]")).not.toBeNull();
            expect([box.width, box.height]).toEqual([11, 11]);
            expect(box.left).toBeGreaterThan(lastLine.right);
            expect(box.top + box.height / 2).toBeGreaterThan(lastLine.top);
            expect(box.top + box.height / 2).toBeLessThan(lastLine.bottom);
            unmount();
        }
    });
});
