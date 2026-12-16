/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import guideStyles from "./index.css?inline";
import { sendCdp } from "../../test/telement/computedStyle";

let stylesheet: HTMLStyleElement;

describe("The mobile guide's stylesheet", () => {
    beforeAll(() => {
        stylesheet = document.createElement("style");
        stylesheet.textContent = guideStyles;
        document.head.append(stylesheet);
    });

    afterAll(() => {
        stylesheet.remove();
    });

    afterEach(async () => {
        await sendCdp("Emulation.setEmulatedMedia", { features: [] });
        document.body.innerHTML = "";
    });

    it.each([
        ["light", "rgb(36, 129, 204)"],
        ["dark", "rgb(46, 166, 255)"],
    ])(
        "draws the links in Telement's accent rather than Compound's green in a %s system theme",
        async (scheme, accent) => {
            await sendCdp("Emulation.setEmulatedMedia", {
                features: [{ name: "prefers-color-scheme", value: scheme }],
            });
            document.body.innerHTML = `
                <a id="f_droid_link" href="#">F-Droid</a>
                <a class="mx_DesktopLink" href="#">Telement Desktop</a>
            `;

            for (const link of document.querySelectorAll("a")) {
                expect(getComputedStyle(link).color).toBe(accent);
            }
        },
    );
});
