/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import compoundTokens from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-base.css?raw";
import compoundStyles from "@vector-im/compound-web/dist/style.css?raw";
import sharedComponentsStyles from "@element-hq/web-shared-components/dist/element-web-shared-components.css?raw";

import lightTheme from "../../../../../../res/themes/light/css/_light.pcss?raw";
import commonStyles from "../../../../../../res/css/_common.pcss?raw";
import fontSizes from "../../../../../../res/css/_font-sizes.pcss?raw";
import accessibleButtonStyles from "../../../../../../res/css/views/elements/_AccessibleButton.pcss?raw";
import messageComposerStyles from "../../../../../../res/css/views/rooms/_MessageComposer.pcss?raw";
import sendWysiwygComposerStyles from "../../../../../../res/css/views/rooms/wysiwyg_composer/_SendWysiwygComposer.pcss?raw";
import formattingButtonsStyles from "../../../../../../res/css/views/rooms/wysiwyg_composer/components/_FormattingButtons.pcss?raw";
import { cornerRadii, toBrowserCss } from "../../../../../test/telement/browserCss";

const ICON = `<svg class="mx_FormattingButtons_Icon" viewBox="0 0 24 24"><rect width="24" height="24" /></svg>`;

/** The DOM FormattingButtons renders, with bold applied to the selection. */
function renderFormattingButtons(): void {
    document.body.innerHTML = `
        <div class="mx_FormattingButtons">
            <button class="mx_AccessibleButton mx_FormattingButtons_Button mx_FormattingButtons_active" aria-label="Bold">${ICON}</button>
            <button class="mx_AccessibleButton mx_FormattingButtons_Button mx_FormattingButtons_Button_hover" aria-label="Italic">${ICON}</button>
        </div>
    `;
}

const FORMATS = ["Bold", "Italic", "Underline", "Strikethrough", "Bulleted list", "Numbered list", "Quote", "Code"];

/**
 * The room's rich text composer row as MessageComposer renders it: the attach button, the composer with its formatting
 * buttons over the field, and the formatting toggle, emoji and send buttons, in a room `width` wide.
 */
function renderComposerRow(width: number): void {
    const composerButton = (label: string, extraClass = ""): string =>
        `<div class="mx_AccessibleButton mx_MessageComposer_button ${extraClass}" role="button" aria-label="${label}">${ICON}</div>`;
    const formattingButtons = [...FORMATS, "Code block", "Link"]
        .map(
            (label) =>
                `<button class="mx_AccessibleButton mx_FormattingButtons_Button mx_FormattingButtons_Button_hover" aria-label="${label}">${ICON}</button>`,
        )
        .join("");
    document.body.innerHTML = `
        <div class="mx_MessageComposer mx_MessageComposer_wysiwyg" style="width: ${width}px">
            <div class="mx_MessageComposer_wrapper">
                <div class="mx_MessageComposer_row">
                    ${composerButton("Attachment")}
                    <div class="mx_SendWysiwygComposer">
                        <div class="mx_FormattingButtons">${formattingButtons}</div>
                        <div class="mx_WysiwygComposer_Editor">
                            <div class="mx_WysiwygComposer_Editor_container">
                                <div class="mx_WysiwygComposer_Editor_content" contenteditable="true">Hello</div>
                            </div>
                        </div>
                    </div>
                    <div class="mx_MessageComposer_actions">
                        ${composerButton("Formatting")}${composerButton("Emoji")}
                        ${composerButton("Send message", "mx_MessageComposer_sendMessage")}
                    </div>
                </div>
            </div>
        </div>
    `;
}

let stylesheet: HTMLStyleElement;

describe("FormattingButtons styles", () => {
    beforeAll(() => {
        stylesheet = document.createElement("style");
        stylesheet.textContent = `
            @layer compound-tokens, compound-web, shared-components, app-web;
            @layer compound-tokens { ${compoundTokens} }
            @layer compound-web { ${compoundStyles} }
            ${sharedComponentsStyles}
            @layer app-web {
                ${toBrowserCss(accessibleButtonStyles, lightTheme)}
                ${toBrowserCss(messageComposerStyles, commonStyles, fontSizes, lightTheme)}
                ${toBrowserCss(sendWysiwygComposerStyles, fontSizes, lightTheme)}
                ${toBrowserCss(formattingButtonsStyles, lightTheme)}
            }
        `;
        document.head.append(stylesheet);
    });

    afterAll(() => {
        stylesheet.remove();
    });

    afterEach(() => {
        document.body.innerHTML = "";
    });

    it("draws the active and the hovered formatting buttons as 28px circles", async () => {
        renderFormattingButtons();
        const italic = document.querySelector<HTMLElement>('[aria-label="Italic"]')!;

        await userEvent.hover(italic);

        for (const button of document.querySelectorAll<HTMLElement>(".mx_FormattingButtons_Button")) {
            const box = button.getBoundingClientRect();
            expect([box.width, box.height]).toEqual([28, 28]);
            expect(cornerRadii(button)).toEqual({ x: 14, y: 14 });
        }
    });

    it("keeps the buttons beside the composer in a narrow room, its formatting buttons wrapping inside it", () => {
        // About as wide as the room beside the room list in a 750px window
        renderComposerRow(477);
        const row = document.querySelector(".mx_MessageComposer_row")!.getBoundingClientRect();
        const composer = document.querySelector(".mx_SendWysiwygComposer")!.getBoundingClientRect();
        const formatting = [...document.querySelectorAll(".mx_FormattingButtons_Button")].map((button) =>
            button.getBoundingClientRect(),
        );

        for (const label of ["Attachment", "Formatting", "Emoji", "Send message"]) {
            const button = document.querySelector(`[aria-label="${label}"]`)!.getBoundingClientRect();
            expect(button.left).toBeGreaterThanOrEqual(row.left);
            expect(button.right).toBeLessThanOrEqual(row.right);
        }
        for (const button of formatting) {
            expect(button.left).toBeGreaterThanOrEqual(composer.left);
            expect(button.right).toBeLessThanOrEqual(composer.right);
        }
        expect(new Set(formatting.map((button) => button.top)).size).toBe(2);
    });

    it("keeps the formatting buttons on one line where they fit", () => {
        renderComposerRow(900);
        const formatting = [...document.querySelectorAll(".mx_FormattingButtons_Button")].map((button) =>
            button.getBoundingClientRect(),
        );

        expect(new Set(formatting.map((button) => button.top)).size).toBe(1);
    });
});
