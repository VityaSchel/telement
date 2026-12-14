/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import compoundTokens from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-base.css?raw";
import compoundSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-semantic.css?raw";
import compoundLightTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-base.css?raw";
import compoundLightSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-semantic.css?raw";
import compoundStyles from "@vector-im/compound-web/dist/style.css?raw";
import sharedComponentsStyles from "@element-hq/web-shared-components/dist/element-web-shared-components.css?raw";

import contextualMenuStyles from "../../../../res/css/structures/_ContextualMenu.pcss?raw";
import iconizedContextMenuStyles from "../../../../res/css/views/context_menus/_IconizedContextMenu.pcss?raw";
import spacePanelStyles from "../../../../res/css/structures/_SpacePanel.pcss?raw";
import { IconizedContextMenuRadio } from "./IconizedContextMenu";

let stylesheet: HTMLStyleElement;

const ICON = `<svg viewBox="0 0 24 24"><rect width="24" height="24" /></svg>`;

function option(id: string, label: string): string {
    return `<li class="mx_IconizedContextMenu_item" role="menuitem" tabindex="-1" id="${id}">${ICON}<span class="mx_IconizedContextMenu_label">${label}</span></li>`;
}

/** A selectable option, its radio checked, as IconizedContextMenuRadio renders it. */
function radioOption(id: string, label: string): string {
    return renderToStaticMarkup(
        createElement(IconizedContextMenuRadio, { id, label, active: true, onClick: () => {} }),
    );
}

/** A menu with two lists of options, the second holding a selectable one. */
function render(): void {
    document.body.innerHTML = `
        <div class="mx_ContextualMenu" id="menu" style="position: static">
            <ul role="none" class="mx_IconizedContextMenu mx_MessageContextMenu">
                <div class="mx_IconizedContextMenu_optionList">
                    ${option("copy", "Copy")}
                    ${option("quote", "Quote")}
                </div>
                <div class="mx_IconizedContextMenu_optionList" id="secondList">
                    ${radioOption("reply", "Reply")}
                </div>
            </ul>
        </div>
    `;
}

/** The DOM of a space's menu, as SpaceContextMenu renders it, with the space's name above the options. */
function renderSpaceMenu(): void {
    document.body.innerHTML = `
        <div class="mx_ContextualMenu" id="menu" style="position: static">
            <ul role="none" class="mx_IconizedContextMenu mx_SpacePanel_contextMenu">
                <div class="mx_SpacePanel_contextMenu_header" id="header">My space</div>
                <div class="mx_IconizedContextMenu_optionList" id="options">
                    ${option("home", "Space home")}
                </div>
            </ul>
        </div>
    `;
}

/** The space's menu with the group of things to add to it after its options, as SpaceContextMenu renders it. */
function renderSpaceMenuWithAddGroup(): void {
    document.body.innerHTML = `
        <div class="mx_ContextualMenu" id="menu" style="position: static">
            <ul role="none" class="mx_IconizedContextMenu mx_SpacePanel_contextMenu">
                <div class="mx_SpacePanel_contextMenu_header">My space</div>
                <div class="mx_IconizedContextMenu_optionList">
                    ${option("home", "Space home")}
                    ${option("settings", "Settings")}
                </div>
                <div class="mx_IconizedContextMenu_optionList mx_IconizedContextMenu_optionList_notFirst" id="addGroup">
                    <div class="mx_SpacePanel_contextMenu_separatorLabel" id="addLabel">Add</div>
                    ${option("room", "Room")}
                    ${option("space", "Space")}
                </div>
            </ul>
        </div>
    `;
}

function rectOf(id: string): DOMRect {
    return document.getElementById(id)!.getBoundingClientRect();
}

describe("IconizedContextMenu", () => {
    beforeAll(async () => {
        stylesheet = document.createElement("style");
        // The browser does the nesting and drops the SCSS variables. Compound's primitives apply only inside a theme
        // class, which this DOM lacks, so the overrides give the borders a color, without which they aren't drawn, and
        // fix the colors the tests compare.
        stylesheet.textContent = `
            ${compoundTokens} ${compoundSemantic} ${compoundLightTheme} ${compoundLightSemantic}
            ${compoundStyles}
            ${sharedComponentsStyles}
            :root {
                --cpd-color-border-interactive-secondary: gray;
                --cpd-color-separator-primary: gray;
                --cpd-color-border-focused: blue;
                --cpd-color-text-secondary: rgb(100, 100, 100);
                --cpd-color-text-critical-primary: rgb(200, 0, 0);
                --cpd-color-icon-critical-primary: rgb(200, 0, 0);
                /* The menus' red hover (telement/tokens.css), which the menu points Compound's critical fill at */
                --tl-color-bg-menu-critical-hovered: rgb(255, 230, 230);
                --cpd-color-text-disabled: rgb(150, 150, 150);
            }
            ${contextualMenuStyles}
            ${iconizedContextMenuStyles}
            ${spacePanelStyles}
        `;
        document.head.append(stylesheet);
    });

    afterAll(() => {
        stylesheet.remove();
    });

    afterEach(() => {
        document.body.innerHTML = "";
    });

    it("insets the items by 4px from the menu's edge, its 1px border included", () => {
        render();
        const menu = rectOf("menu");

        expect(rectOf("copy").top - menu.top).toBe(4);
        expect(rectOf("copy").left - menu.left).toBe(4);
        expect(menu.right - rectOf("copy").right).toBe(4);
        expect(menu.bottom - rectOf("reply").bottom).toBe(4);
    });

    it("rounds the menu with an item highlight's radius plus that inset, so the corners are concentric", () => {
        render();

        expect(getComputedStyle(document.getElementById("menu")!).borderRadius).toBe("12px");
        for (const id of ["copy", "quote", "reply"]) {
            expect(getComputedStyle(document.getElementById(id)!).borderRadius).toBe("8px");
        }
    });

    it("keeps the item highlights 2px from the separator between the lists", () => {
        render();
        const separator = document.getElementById("secondList")!;

        expect(getComputedStyle(separator).borderTopWidth).toBe("1px");
        expect(rectOf("secondList").top - rectOf("quote").bottom).toBe(2);
        expect(rectOf("reply").top - rectOf("secondList").top).toBe(2 + 1);
    });

    it("gives the items the room menus' size: 32px rows, their 16px icons centered and 12px from the start", () => {
        render();
        const item = rectOf("copy");
        const icon = document.querySelector("#copy svg")!.getBoundingClientRect();
        const label = document.querySelector("#copy .mx_IconizedContextMenu_label")!.getBoundingClientRect();

        expect(item.height).toBe(32);
        expect(rectOf("quote").top).toBe(item.bottom);
        expect(icon.width).toBe(16);
        expect(icon.top - item.top).toBe(8);
        expect(item.bottom - icon.bottom).toBe(8);
        expect(icon.left - item.left).toBe(12);
        // The label's padding puts it 10px after the icon; its line is centered on the row
        expect(label.left - icon.right).toBe(0);
        expect(
            parseFloat(getComputedStyle(document.querySelector("#copy .mx_IconizedContextMenu_label")!).paddingLeft),
        ).toBe(10);
        expect(label.top + label.height / 2).toBe(item.top + item.height / 2);
    });

    it("puts what the items hold 16px from the menu's edge", () => {
        render();
        const menu = rectOf("menu");

        expect(document.querySelector("#copy svg")!.getBoundingClientRect().left - menu.left).toBe(16);
    });

    it("puts the radio of a selectable option where an icon would be, 10px before its label", () => {
        render();
        const radio = document.querySelector("#reply .mx_IconizedContextMenu_selection")!.getBoundingClientRect();
        const labelElement = document.querySelector("#reply .mx_IconizedContextMenu_label")!;
        const label = labelElement.getBoundingClientRect();

        expect(radio.left - rectOf("menu").left).toBe(16);
        // The label's padding puts its text 10px after the radio, as after an icon
        expect(label.left).toBe(radio.right);
        expect(getComputedStyle(labelElement).paddingInlineStart).toBe("10px");
        expect(radio.top + radio.height / 2).toBe(label.top + label.height / 2);
    });

    it("paints destructive items red, with a red highlight", async () => {
        render();
        const reply = document.getElementById("reply")!;
        reply.classList.add("mx_IconizedContextMenu_option_red");
        await userEvent.hover(reply);

        expect(getComputedStyle(reply).color).toBe("rgb(200, 0, 0)");
        expect(getComputedStyle(reply).backgroundColor).toBe("rgb(255, 230, 230)");
    });

    it("shows a disabled item in Compound's disabled color instead of fading it", () => {
        render();
        const copy = document.getElementById("copy")!;
        copy.classList.add("mx_AccessibleButton_disabled");

        expect(getComputedStyle(copy).opacity).toBe("1");
        expect(getComputedStyle(copy).color).toBe("rgb(150, 150, 150)");
    });

    it("draws the keyboard focus ring inside the item's highlight, clear of the menu's border", async () => {
        render();
        const item = document.getElementById("quote")!;
        // Focus moved after a key press, as the menu's arrow keys move it, matches :focus-visible
        await userEvent.keyboard("{Shift}");
        item.focus();

        expect(item.matches(":focus-visible")).toBe(true);
        const style = getComputedStyle(item);
        expect(style.outlineStyle).toBe("solid");
        expect(style.outlineWidth).toBe("2px");
        expect(style.outlineOffset).toBe("-2px");
        expect(style.outlineColor).toBe("rgb(0, 0, 255)");
        // The ring's outer edge is the highlight's, 4px from the menu's edge and 3px from its 1px border
        expect(item.getBoundingClientRect().left - rectOf("menu").left).toBe(4);
    });

    it("lines the space menu's header up with the icons of its items, 12px from the menu's top and the separator", () => {
        renderSpaceMenu();
        const menu = rectOf("menu");
        const header = rectOf("header");
        const separator = rectOf("options");

        expect(header.left - menu.left).toBe(16);
        expect(document.querySelector("#home svg")!.getBoundingClientRect().left - menu.left).toBe(16);
        expect(header.top - menu.top).toBe(12);
        expect(getComputedStyle(document.getElementById("options")!).borderTopWidth).toBe("1px");
        expect(separator.top - header.bottom).toBe(12);
    });

    it("titles the space menu's Add group with a 32px row under a separator, its text on the items' content edge", () => {
        renderSpaceMenuWithAddGroup();
        const menu = rectOf("menu");
        const label = document.getElementById("addLabel")!;
        const text = document.createRange();
        text.selectNodeContents(label);
        const style = getComputedStyle(label);

        // The separator 2px under the options before it, the title row 2px under the separator, as items are
        expect(getComputedStyle(document.getElementById("addGroup")!).borderTopWidth).toBe("1px");
        expect(rectOf("addGroup").top - rectOf("settings").bottom).toBe(2);
        expect(rectOf("addLabel").top - rectOf("addGroup").top).toBe(2 + 1);
        expect(rectOf("addLabel").height).toBe(32);
        expect(rectOf("room").top).toBe(rectOf("addLabel").bottom);
        // Compound's menu title text: 13px semibold in the secondary color, centered on its row
        expect(style.fontSize).toBe("13px");
        expect(style.fontWeight).toBe("600");
        expect(style.color).toBe("rgb(100, 100, 100)");
        expect(text.getBoundingClientRect().left - menu.left).toBe(16);
        const textBox = text.getBoundingClientRect();
        // Within a pixel: the text's box follows the fallback font's metrics, which aren't symmetric
        expect(Math.abs(textBox.top + textBox.height / 2 - (rectOf("addLabel").top + 16))).toBeLessThanOrEqual(1);
    });
});
