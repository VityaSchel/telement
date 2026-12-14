/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Button } from "@vector-im/compound-web";
import compoundBase from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-base.css?raw";
import compoundSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-semantic.css?raw";
import compoundLightTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-base.css?raw";
import compoundLightSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-semantic.css?raw";
import compoundDarkTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-dark-base.css?raw";
import compoundDarkSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-dark-semantic.css?raw";
import compoundStyles from "@vector-im/compound-web/dist/style.css?raw";

// The package doesn't export its token stylesheet on its own
// eslint-disable-next-line no-restricted-imports
import telementTokens from "../../../../packages/shared-components/src/telement/tokens.css?raw";
import commonStyles from "../../res/css/_common.pcss?raw";
import fontSizes from "../../res/css/_font-sizes.pcss?raw";
import lightTheme from "../../res/themes/light/css/_light.pcss?raw";
import themeSwitchStyles from "../../res/css/telement/_ThemeSwitch.pcss?raw";
import accessibleButtonStyles from "../../res/css/views/elements/_AccessibleButton.pcss?raw";
import fieldStyles from "../../res/css/views/elements/_Field.pcss?raw";
import toggleSwitchStyles from "../../res/css/views/elements/_ToggleSwitch.pcss?raw";
import { toBrowserCss } from "../test/telement/browserCss";
import { suspendTransitions, THEME_SWITCHING_CLASS } from "./theme/suspendTransitions";

/**
 * Controls that animate their colors when hovered or pressed, which a theme switch used to fade too: the app's filled
 * and outline buttons, a field's border and floating label, a switch and Compound's button.
 */
function renderControls(): void {
    document.body.innerHTML = `
        <div class="mx_AccessibleButton mx_AccessibleButton_hasKind mx_AccessibleButton_kind_primary" role="button" data-testid="primary">Save</div>
        <div class="mx_AccessibleButton mx_AccessibleButton_hasKind mx_AccessibleButton_kind_primary_outline" role="button" data-testid="outline">Cancel</div>
        <div class="mx_Field mx_Field_input" data-testid="field">
            <input id="name" placeholder="Name"><label for="name" data-testid="label">Name</label>
        </div>
        <div class="mx_ToggleSwitch mx_ToggleSwitch_on mx_ToggleSwitch_enabled" role="switch" data-testid="switch">
            <div class="mx_ToggleSwitch_ball"></div>
        </div>
        ${renderToStaticMarkup(createElement(Button, { kind: "primary" }, "Continue"))}
    `;
}

function get(testId: string): HTMLElement {
    // Compound's button takes no test ID, and is the only <button> here
    if (testId === "compound") return document.querySelector<HTMLElement>("button")!;
    return document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)!;
}

/** The colors that animate in each control, as they are drawn now. */
function drawnColors(): string[] {
    const style = (testId: string): CSSStyleDeclaration => getComputedStyle(get(testId));
    return [
        style("primary").backgroundColor,
        style("primary").color,
        style("outline").borderColor,
        style("field").borderColor,
        style("label").color,
        style("switch").backgroundColor,
        style("compound").backgroundColor,
        style("compound").color,
    ];
}

/** Switches the theme as setTheme does: Compound's class on the body, in place of the old theme's. */
function switchBodyTheme(from: string, to: string): void {
    document.body.classList.replace(from, to);
}

function nextFrame(): Promise<void> {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

let stylesheet: HTMLStyleElement;

describe("Switching themes", () => {
    beforeAll(() => {
        stylesheet = document.createElement("style");
        stylesheet.textContent = `
            @layer compound-tokens, compound-web, shared-components, app-web;
            @layer compound-tokens {
                ${compoundBase} ${compoundSemantic}
                ${compoundLightTheme} ${compoundLightSemantic} ${compoundDarkTheme} ${compoundDarkSemantic}
            }
            @layer compound-web { ${compoundStyles} }
            @layer shared-components { ${telementTokens} }
            @layer app-web {
                ${toBrowserCss(accessibleButtonStyles, commonStyles, lightTheme)}
                ${toBrowserCss(fieldStyles, commonStyles, lightTheme, fontSizes)}
                ${toBrowserCss(toggleSwitchStyles, commonStyles, lightTheme, fontSizes)}
                ${themeSwitchStyles}
            }
        `;
        document.head.append(stylesheet);
    });

    afterAll(() => {
        stylesheet.remove();
    });

    afterEach(async () => {
        document.body.className = "";
        document.body.innerHTML = "";
        // Let a pending resume run, so that the next test starts with transitions on
        await nextFrame();
        await nextFrame();
        await nextFrame();
    });

    it("draws buttons, fields and switches in the new theme's colors in the frame the theme changes", () => {
        // Controls drawn for the first time in a theme have nothing to transition from
        document.body.className = "cpd-theme-light";
        renderControls();
        const light = drawnColors();
        document.body.className = "cpd-theme-dark";
        renderControls();
        const dark = drawnColors();
        dark.forEach((color, i) => expect(color).not.toBe(light[i]));

        const resume = suspendTransitions();
        switchBodyTheme("cpd-theme-dark", "cpd-theme-light");

        expect(document.documentElement).toHaveClass(THEME_SWITCHING_CLASS);
        expect(drawnColors()).toEqual(light);
        resume();
    });

    it("transitions hover and press colors again once a frame has been drawn in the new theme", async () => {
        document.body.classList.add("cpd-theme-light");
        renderControls();
        const durations = [
            getComputedStyle(get("primary")).transitionDuration,
            getComputedStyle(get("label")).transitionDuration,
        ];
        expect(durations).not.toContain("0s");
        const resume = suspendTransitions();
        switchBodyTheme("cpd-theme-light", "cpd-theme-dark");
        expect(getComputedStyle(get("primary")).transitionDuration).toBe("0s");

        resume();
        await nextFrame();
        expect(document.documentElement).toHaveClass(THEME_SWITCHING_CLASS);
        await nextFrame();
        await nextFrame();

        expect(document.documentElement).not.toHaveClass(THEME_SWITCHING_CLASS);
        expect([
            getComputedStyle(get("primary")).transitionDuration,
            getComputedStyle(get("label")).transitionDuration,
        ]).toEqual(durations);
    });
});
