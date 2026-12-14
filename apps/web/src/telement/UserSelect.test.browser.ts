/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

// eslint-disable-next-line no-restricted-imports
import searchFieldViewStyles from "../../../../packages/shared-components/src/telement/core/SearchFieldView/SearchFieldView.module.css?raw";
import fontSizes from "../../res/css/_font-sizes.pcss?raw";
import userSelectStyles from "../../res/css/telement/_UserSelect.pcss?raw";
import eventTileStyles from "../../res/css/views/rooms/_EventTile.pcss?raw";
import lightTheme from "../../res/themes/light/css/_light.pcss?raw";
import { moduleCss, toBrowserCss } from "../test/telement/browserCss";

// The search field's and the message's selection rules are the real stylesheets, in the cascade layers the app loads
// them into; the chip's is a stand-in.
const upstreamStyles = `
@layer compound-web, shared-components, app-web;

@layer compound-web {
    /* A library rule that makes a chip's text selectable, which Telement's rules must override; Compound itself
       declares none */
    .compoundChip { user-select: text; }
}

@layer shared-components {
    ${moduleCss(searchFieldViewStyles, "SearchFieldView")}
}

@layer app-web {
    ${toBrowserCss(eventTileStyles, fontSizes, lightTheme)}
    ${userSelectStyles}
}
`;

let stylesheet: HTMLStyleElement;

function render(html: string): void {
    document.body.innerHTML = html;
}

const byId = (id: string): HTMLElement => document.getElementById(id)!;

/** What a triple click on an element selects, as the reader would select a line or a paragraph. */
async function selectedByTripleClick(id: string): Promise<string> {
    document.getSelection()!.removeAllRanges();
    await userEvent.tripleClick(byId(id));
    return document.getSelection()!.toString().trim();
}

/** Expects each element's computed `user-select` to be the value, by its id, so that a failure names the wrong ones. */
function expectUserSelect(ids: string[], value: string): void {
    expect(Object.fromEntries(ids.map((id) => [id, getComputedStyle(byId(id)).userSelect]))).toEqual(
        Object.fromEntries(ids.map((id) => [id, value])),
    );
}

describe("Telement's text selection", () => {
    beforeAll(() => {
        stylesheet = document.createElement("style");
        stylesheet.textContent = upstreamStyles;
        document.head.append(stylesheet);
    });

    afterAll(() => {
        stylesheet.remove();
    });

    afterEach(() => {
        document.getSelection()!.removeAllRanges();
        document.body.innerHTML = "";
    });

    it("keeps the text of buttons, menu items, tabs, chips, rows and labels from being selected", () => {
        render(`
            <button id="button"><span>Invite</span></button>
            <div class="mx_AccessibleButton" id="accessibleButton">Settings</div>
            <div role="button" id="roleButton">Expand</div>
            <ul role="menu">
                <li role="menuitem" id="menuItem">Copy text</li>
                <li role="menuitemcheckbox" id="menuCheckbox">Show hidden events</li>
                <li role="menuitemradio" id="menuRadio">Newest first</li>
            </ul>
            <div role="tablist"><button role="tab" id="tab">Appearance</button></div>
            <label class="compoundChip" id="chip"><input type="checkbox" id="chipCheckbox" />Unread</label>
            <div role="listbox"><div role="option" id="row">Design team</div></div>
            <label id="checkboxLabel"><input type="checkbox" /><span>Show typing</span></label>
            <div role="checkbox" id="roleCheckbox">Mute</div>
            <div role="switch" id="switch">Notifications</div>
            <div role="radio" id="radio">Light</div>
            <div role="gridcell" id="cell">👍</div>
            <div role="treeitem" id="space">Studio</div>
            <details><summary id="summary">Advanced</summary></details>
            <select id="select"><option id="option">Newest</option></select>
            <div role="slider" id="slider">50%</div>
        `);

        const controls = [
            "button",
            "accessibleButton",
            "roleButton",
            "menuItem",
            "menuCheckbox",
            "menuRadio",
            "tab",
            "chip",
            "row",
            "checkboxLabel",
            "roleCheckbox",
            "switch",
            "radio",
            "cell",
            "space",
            "summary",
            "select",
            "option",
            "slider",
        ];
        expectUserSelect(controls, "none");
        // A checkbox is not a text field, so it doesn't take back the selection its label turns off
        expect(getComputedStyle(byId("chipCheckbox")).userSelect).not.toBe("text");
    });

    it("selects nothing when the reader triple-clicks a control or what it holds", async () => {
        render(`
            <p>Before</p>
            <button id="button"><span id="buttonLabel">Invite people</span></button>
            <div role="menuitem" id="menuItem">Copy text</div>
            <div role="tab" id="tab">Appearance</div>
            <p>After</p>
        `);

        const selected: Record<string, string> = {};
        for (const id of ["button", "buttonLabel", "menuItem", "tab"]) selected[id] = await selectedByTripleClick(id);

        expect(selected).toEqual({ button: "", buttonLabel: "", menuItem: "", tab: "" });
    });

    it("keeps message text selectable, with the controls inside it, like a revealed spoiler", async () => {
        render(`
            <div class="mx_EventTile_content">
                <div class="mx_EventTile_body" id="body">
                    Meet at <a href="https://example.org" id="link">the usual place</a>
                    <button class="mx_EventTile_spoiler visible" id="spoiler"><span class="mx_EventTile_spoiler_content" id="spoilerText">at noon</span></button>
                </div>
            </div>
            <div class="mx_EventTile_content">
                <div class="mx_EventTile_body" id="details"><details open><summary id="summary">Notes</summary>Bring the drafts</details></div>
            </div>
        `);

        expectUserSelect(["body", "link", "spoiler", "spoilerText", "summary"], "auto");
        // The spoiler's text is in what the reader selects across the message
        expect(await selectedByTripleClick("body")).toMatch(/^Meet at the usual place\s+at noon$/);
    });

    it("keeps text fields and composers selectable, also inside a control such as a search field's label", async () => {
        render(`
            <label id="searchField"><input class="SearchFieldView_input" id="search" value="design" /></label>
            <label id="nameField">Name <input id="name" value="Alice" /></label>
            <div role="button" id="dropTarget"><textarea id="topic">Mockups</textarea></div>
            <div class="mx_AccessibleButton"><div contenteditable="true" id="composer">A draft</div></div>
        `);

        expectUserSelect(["searchField", "nameField", "dropTarget"], "none");
        expectUserSelect(["search", "name", "topic", "composer"], "text");

        await userEvent.tripleClick(byId("name"));
        const name = byId("name") as HTMLInputElement;
        expect(name.value.slice(name.selectionStart!, name.selectionEnd!)).toBe("Alice");
        expect(await selectedByTripleClick("composer")).toBe("A draft");
    });
});
