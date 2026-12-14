/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, beforeAll } from "vitest";
import compoundWebStyles from "@vector-im/compound-web/dist/style.css?inline";

/**
 * Puts Compound's component styles in a layer below the views', as the app does, for the tests of the describe it is
 * called in, so that a view's own rules, such as its headings' size, win over Compound's.
 */
export function installCompoundWebLayer(): void {
    const layer = document.createElement("style");
    beforeAll(() => {
        layer.textContent = `@layer compound-web { ${compoundWebStyles} }`;
        document.head.append(layer);
    });
    afterAll(() => layer.remove());
}
