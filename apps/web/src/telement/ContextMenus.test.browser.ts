/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import compoundBase from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-base.css?raw";
import compoundSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-semantic.css?raw";
import compoundLightTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-base.css?raw";
import compoundDarkTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-dark-base.css?raw";

// The package doesn't export its token stylesheet on its own
// eslint-disable-next-line no-restricted-imports
import telementTokens from "../../../../packages/shared-components/src/telement/tokens.css?raw";
import commonStyles from "../../res/css/_common.pcss?raw";
import contextualMenuStyles from "../../res/css/structures/_ContextualMenu.pcss?raw";
import legacyCallMenuStyles from "../../res/css/views/context_menus/_LegacyCallContextMenu.pcss?raw";
import genericDropdownMenuStyles from "../../res/css/structures/_GenericDropdownMenu.pcss?raw";
import networkDropdownStyles from "../../res/css/views/directory/_NetworkDropdown.pcss?raw";
import readReceiptGroupStyles from "../../res/css/views/rooms/_ReadReceiptGroup.pcss?raw";
import lightTheme from "../../res/themes/light/css/_light.pcss?raw";
import { toBrowserCss } from "../test/telement/browserCss";
import { keyboardFocus, outlineRing, textBox, tokenColor } from "../test/telement/computedStyle";

/** Compound's RadioInput, sized as its stylesheet sizes it */
function radio(className: string, checked: boolean): string {
    return (
        `<div class="${className}" style="display: inline-flex; inline-size: 20px; block-size: 20px">` +
        `<input type="radio" style="margin: 0; inline-size: 20px; block-size: 20px"${checked ? " checked" : ""}></div>`
    );
}

/** The room directory's server picker, as NetworkDropdown renders it, with Matrix on matrix.org selected. */
function renderServerPicker(): void {
    const option = (id: string, label: string, checked: boolean): string =>
        `<div class="mx_AccessibleButton mx_GenericDropdownMenu_Option mx_GenericDropdownMenu_Option--item" ` +
        `role="menuitemradio" id="${id}" aria-checked="${checked}" tabindex="-1">` +
        radio("mx_GenericDropdownMenu_Option--selection", checked) +
        `<div class="mx_GenericDropdownMenu_Option--label"><span>${label}</span></div></div>`;
    document.body.innerHTML = `
        <div class="mx_ContextualMenu_wrapper mx_GenericDropdownMenu_wrapper mx_NetworkDropdown_wrapper cpd-theme-light"
            style="top: 48px; left: 48px">
            <div class="mx_ContextualMenu" role="menu" id="menu">
                <div class="mx_GenericDropdownMenu_Option mx_GenericDropdownMenu_Option--header" id="header">
                    <div class="mx_GenericDropdownMenu_Option--label"><span>matrix.org</span><span>Your server</span></div>
                </div>
                ${option("matrix", "Matrix", true)}
                ${option("irc", "IRC", false)}
                <span class="mx_GenericDropdownMenu_divider" id="divider"></span>
                <div class="mx_AccessibleButton mx_GenericDropdownMenu_Option mx_GenericDropdownMenu_Option--item"
                    role="menuitemradio" id="add" aria-checked="false" tabindex="-1">
                    <svg viewBox="0 0 24 24"><path d="M11 5h2v14h-2zM5 11h14v2H5z" /></svg>
                    <div class="mx_GenericDropdownMenu_Option--label"><span>Add new server…</span></div>
                </div>
            </div>
        </div>
    `;
}

/** The read receipts popup, as ReadReceiptGroup renders it for two people. */
function renderReceiptsPopup(theme = "cpd-theme-light"): void {
    const person = (id: string, name: string, time: string): string =>
        `<div class="mx_AccessibleButton mx_ReadReceiptGroup_person" role="menuitem" id="${id}" tabindex="-1">` +
        `<span class="mx_BaseAvatar" style="display: inline-block; inline-size: 24px; block-size: 24px"></span>` +
        `<div class="mx_ReadReceiptGroup_name"><p>${name}</p><p class="mx_ReadReceiptGroup_secondary">${time}</p></div>` +
        `</div>`;
    document.body.innerHTML = `
        <div class="mx_ContextualMenu_wrapper ${theme}" style="top: 48px; left: 48px">
            <div class="mx_ContextualMenu mx_ReadReceiptGroup_popup" role="menu" id="menu">
                <div class="mx_AutoHideScrollbar">
                    <h3 class="mx_ReadReceiptGroup_title" role="menuitem" tabindex="-1" id="title">Seen by 2 people</h3>
                    ${person("alice", "Alice", "14:02")}
                    ${person("bob", "Bartholomew Montgomery-Fitzgerald of the Northern Reaches", "Thu, 9:41")}
                </div>
            </div>
        </div>
    `;
}

/** LegacyCallContextMenu for a call that can be transferred. */
function renderLegacyCallMenu(): void {
    document.body.innerHTML = `
        <div class="mx_ContextualMenu_wrapper cpd-theme-light" style="top: 48px; left: 48px">
            <div class="mx_ContextualMenu mx_ContextualMenu_left mx_ContextualMenu_top" role="menu" id="menu">
                <div class="mx_AccessibleButton mx_LegacyCallContextMenu_item" role="menuitem" tabindex="-1">Hold</div>
                <div class="mx_AccessibleButton mx_LegacyCallContextMenu_item" role="menuitem" tabindex="-1">Transfer</div>
            </div>
        </div>
    `;
}

function rectOf(element: Element): DOMRect {
    return element.getBoundingClientRect();
}

/** Focuses the item as the keyboard does, so that it matches :focus-visible, and returns its focus ring. */
async function keyboardFocusRing(item: HTMLElement): Promise<string> {
    return outlineRing(await keyboardFocus(item));
}

let stylesheet: HTMLStyleElement;

describe("Legacy context menus", () => {
    beforeAll(() => {
        stylesheet = document.createElement("style");
        stylesheet.textContent = `
            ${compoundBase} ${compoundSemantic} ${compoundLightTheme} ${compoundDarkTheme} ${telementTokens}
            body { font: var(--cpd-font-body-md-regular); }
            ${[
                contextualMenuStyles,
                legacyCallMenuStyles,
                genericDropdownMenuStyles,
                networkDropdownStyles,
                readReceiptGroupStyles,
            ]
                .map((styles) => toBrowserCss(styles, commonStyles, lightTheme))
                .join("\n")}
        `;
        document.head.append(stylesheet);
    });

    afterAll(() => {
        stylesheet.remove();
    });

    afterEach(() => {
        document.body.innerHTML = "";
    });

    describe("the room directory's server picker", () => {
        it("lays out 32px rows inset 4px, radios and the add icon 16px in, and labels 10px after them", () => {
            renderServerPicker();
            const menu = rectOf(document.getElementById("menu")!);
            const items = [...document.querySelectorAll<HTMLElement>(".mx_GenericDropdownMenu_Option")];

            expect(rectOf(items[0]).top - menu.top).toBe(4);
            expect(menu.bottom - rectOf(items.at(-1)!).bottom).toBe(4);
            for (const item of items) {
                expect(rectOf(item).height).toBe(32);
                expect(rectOf(item).left - menu.left).toBe(4);
                expect(menu.right - rectOf(item).right).toBe(4);
                expect(getComputedStyle(item).borderRadius).toBe("8px");
            }
            // The group's title starts where the options' radios do
            expect(textBox(document.querySelector("#header span")!).left - menu.left).toBe(16);
            for (const id of ["matrix", "irc", "add"]) {
                const option = document.getElementById(id)!;
                const marker = rectOf(option.firstElementChild!);
                expect([marker.width, marker.left - menu.left]).toEqual([20, 16]);
                expect(textBox(option.querySelector("span")!).left - marker.right).toBe(10);
            }
            // The separator keeps the rows 2px clear of it
            const divider = rectOf(document.getElementById("divider")!);
            expect(divider.top - rectOf(document.getElementById("irc")!).bottom).toBe(2);
            expect(rectOf(document.getElementById("add")!).top - divider.bottom).toBe(2);
        });

        it("highlights the hovered option and draws the focus ring inside its highlight", async () => {
            renderServerPicker();
            const irc = document.getElementById("irc")!;
            const rest = getComputedStyle(irc).backgroundColor;

            await userEvent.hover(irc);
            expect(getComputedStyle(irc).backgroundColor).not.toBe(rest);
            expect(await keyboardFocusRing(document.getElementById("matrix")!)).toBe("solid 2px -2px");
        });
    });

    describe("the read receipts popup", () => {
        it("has the menus' corners and a title like Compound's, with the people in 32px rows inset 4px", () => {
            renderReceiptsPopup();
            const menuElement = document.getElementById("menu")!;
            const menu = rectOf(menuElement);
            const title = document.getElementById("title")!;
            const people = [...document.querySelectorAll<HTMLElement>(".mx_ReadReceiptGroup_person")];

            expect(getComputedStyle(menuElement).borderRadius).toBe("12px");
            expect(textBox(title).left - menu.left).toBe(16);
            expect(getComputedStyle(title).fontWeight).toBe("600");
            expect(getComputedStyle(title).borderBottomStyle).toBe("solid");
            expect(rectOf(people[0]).top - rectOf(title).bottom).toBe(2);
            expect(menu.bottom - rectOf(people[1]).bottom).toBe(4);
            for (const person of people) {
                expect(rectOf(person).height).toBe(32);
                expect([rectOf(person).left - menu.left, menu.right - rectOf(person).right]).toEqual([4, 4]);
                expect(getComputedStyle(person).borderRadius).toBe("8px");
                const avatar = rectOf(person.querySelector(".mx_BaseAvatar")!);
                expect(avatar.left - menu.left).toBe(16);
                expect(textBox(person.querySelector("p")!).left - avatar.right).toBe(10);
                // The time ends where the row's content does, and a long name gives way to it
                expect(menu.right - rectOf(person.querySelector(".mx_ReadReceiptGroup_secondary")!).right).toBe(16);
            }
            const longName = people[1].querySelector("p")!;
            expect(longName.scrollWidth).toBeGreaterThan(longName.clientWidth);
        });

        it.each(["cpd-theme-light", "cpd-theme-dark"])(
            "underlines the title with the menus' separator, a step further in a dark theme, in %s",
            (theme) => {
                renderReceiptsPopup(theme);
                const menu = document.getElementById("menu")!;

                expect(getComputedStyle(document.getElementById("title")!).borderBottomColor).toBe(
                    tokenColor("--tl-color-separator-floating", menu),
                );
            },
        );

        it("highlights the hovered person and draws the focus ring inside the highlight", async () => {
            renderReceiptsPopup();
            const [alice, bob] = document.querySelectorAll<HTMLElement>(".mx_ReadReceiptGroup_person");
            const rest = getComputedStyle(bob).backgroundColor;

            await userEvent.hover(bob);
            expect(getComputedStyle(bob).backgroundColor).not.toBe(rest);
            expect(await keyboardFocusRing(alice)).toBe("solid 2px -2px");
        });
    });

    describe("the legacy call menu", () => {
        it("insets the items 4px from the menu's edge, rounded concentrically with it, the text 16px in", () => {
            renderLegacyCallMenu();
            const menu = rectOf(document.getElementById("menu")!);
            const items = [...document.querySelectorAll(".mx_LegacyCallContextMenu_item")];

            expect(rectOf(items[0]).top - menu.top).toBe(4);
            expect(menu.bottom - rectOf(items[1]).bottom).toBe(4);
            expect(rectOf(items[1]).top).toBe(rectOf(items[0]).bottom);
            for (const item of items) {
                expect(rectOf(item).left - menu.left).toBe(4);
                expect(menu.right - rectOf(item).right).toBe(4);
                expect(rectOf(item).height).toBe(32);
                expect(getComputedStyle(item).borderRadius).toBe("8px");
                expect(textBox(item).left - menu.left).toBe(16);
            }
        });

        it("highlights the hovered item and draws the focus ring inside its highlight", async () => {
            renderLegacyCallMenu();
            const [hold, transfer] = document.querySelectorAll<HTMLElement>(".mx_LegacyCallContextMenu_item");
            const rest = getComputedStyle(hold).backgroundColor;

            await userEvent.hover(hold);
            expect(getComputedStyle(hold).backgroundColor).not.toBe(rest);
            expect(await keyboardFocusRing(transfer)).toBe("solid 2px -2px");
        });
    });
});
