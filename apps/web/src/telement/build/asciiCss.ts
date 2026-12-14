/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type Plugin } from "postcss";

/** Replaces each non-ASCII character with its CSS escape. */
function escapeNonAscii(css: string): string {
    // The space ends the escape, so that a digit or letter after it isn't read as part of it
    return css.replace(/[^\0-\x7f]/gu, (character) => `\\${character.codePointAt(0)!.toString(16)} `);
}

/**
 * A PostCSS plugin that escapes every non-ASCII character, so a stylesheet reads the same in any encoding: one served
 * without a charset takes the page's, which showed U+200B as "â€‹". Escapes in the sources aren't enough, as the shared
 * components' build turns them back into characters.
 */
export function asciiCss(): Plugin {
    return {
        postcssPlugin: "telement-ascii-css",
        // After every other plugin, so what they add is escaped too
        OnceExit(root) {
            root.walk((node) => {
                if (node.type === "decl") {
                    node.prop = escapeNonAscii(node.prop);
                    node.value = escapeNonAscii(node.value);
                } else if (node.type === "rule") {
                    node.selector = escapeNonAscii(node.selector);
                } else if (node.type === "atrule") {
                    node.params = escapeNonAscii(node.params);
                }
            });
        },
    };
}
