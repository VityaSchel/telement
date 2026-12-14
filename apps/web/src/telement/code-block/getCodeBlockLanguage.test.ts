/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";
import { type Element as ParserElement, htmlToDOM } from "html-react-parser";

import { getCodeBlockLanguage } from "./getCodeBlockLanguage";

describe("getCodeBlockLanguage", () => {
    it.each([
        [
            "the language among other classes",
            '<pre><code class="hljs language-objective-c">x</code></pre>',
            "objective-c",
        ],
        ["no language from a bare prefix", '<pre><code class="language-">x</code></pre>', undefined],
        ["no language from a block without code", "<pre>x</pre>", undefined],
    ])("reads %s", (_name, html, language) => {
        const [pre] = htmlToDOM(html) as ParserElement[];

        expect(getCodeBlockLanguage(pre)).toBe(language);
    });
});
