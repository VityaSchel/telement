/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { getEmojiRegex } from "../../HtmlUtils";

/**
 * What the composer holds, in the shape of the composer writing it: the plain composer's parts (text, emoji, pills and
 * the like), or the rich text composer's HTML, which its plain text mode writes too.
 */
export type ComposerMessage =
    | { kind: "parts"; parts: ReadonlyArray<{ type: string; text: string }> }
    | { kind: "html"; html: string };

/** The plain composer's parts that aren't text: pills of people, rooms and @room. */
const PILL_PARTS = new Set(["user-pill", "room-pill", "at-room-pill"]);

/** The elements that only break the rich text composer's lines, which say nothing about the text. */
const LINE_ELEMENTS = new Set(["P", "DIV", "BR"]);

/** Spaces, including zero-width ones, which Element leaves out when it tells whether a message is all emoji. */
const SEPARATORS = /[\u200B\s]/g;

/** The text of a message, or nothing when it holds more than text, such as a pill, a link or formatting. */
function plainText(message: ComposerMessage): string | null {
    if (message.kind === "parts") {
        if (message.parts.some((part) => PILL_PARTS.has(part.type))) return null;
        return message.parts.map((part) => part.text).join("");
    }
    const body = new DOMParser().parseFromString(message.html, "text/html").body;
    if (Array.from(body.querySelectorAll("*")).some((element) => !LINE_ELEMENTS.has(element.tagName))) return null;
    return body.textContent ?? "";
}

/**
 * The emoji of a message made of emoji alone, in order, else null. Skin tones, presentation selectors and ZWJ
 * sequences belong to their emoji; spaces between them are left out, as when Element shows such a message in big
 * emoji. Any other text, a pill or formatting makes it not emoji.
 */
export function emojiOfMessage(message: ComposerMessage | null): string[] | null {
    const text = message && plainText(message)?.replace(SEPARATORS, "");
    if (!text) return null;
    const emoji = getEmojiRegex();
    const found = text.match(new RegExp(emoji.source, `${emoji.flags}g`)) ?? [];
    return found.join("") === text ? found : null;
}
