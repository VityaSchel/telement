/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { omit } from "lodash";
import type { ImageInfo } from "matrix-js-sdk/src/types";

import { getEmojiRegex } from "../../HtmlUtils";
import { BRIDGED_STICKER_FIELD, STICKER_EMOJI_FIELD, TELEGRAM_STICKER_FIELD } from "./imagePackEvents";

/**
 * Telegram's limit of emoji per sticker.
 */
export const MAX_STICKER_EMOJI = 20;

const SKIN_TONE_OR_PRESENTATION = /[\u{1F3FB}-\u{1F3FF}]|\uFE0F/gu;

/**
 * Something carrying a sticker's text and info: a pack image or the content of an `m.sticker` event.
 */
interface StickerLike {
    body?: unknown;
    info?: unknown;
    [key: string]: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function emojiPattern(): RegExp {
    const emoji = getEmojiRegex();
    return new RegExp(emoji.source, `${emoji.flags}g`);
}

/**
 * Pictographs that default to text presentation, written without U+FE0F, as Telegram sends some sticker emoji (✌ for
 * ✌️, 👁 for 👁️). Not before a skin tone, whose sequence takes no selector.
 */
const UNQUALIFIED_PICTOGRAPH = /(?=\P{Emoji_Presentation})(\p{Extended_Pictographic})(?![︎️])(?![\u{1F3FB}-\u{1F3FF}])/gu;

/** A keycap's base without U+FE0F: 1⃣ for 1️⃣. */
const UNQUALIFIED_KEYCAP = /([0-9#*])(?=⃣)/gu;

/**
 * A text with its emoji in their fully qualified form, the one the emoji pattern matches.
 */
function qualifyEmoji(text: string): string {
    return text.replace(UNQUALIFIED_PICTOGRAPH, "$1️").replace(UNQUALIFIED_KEYCAP, "$1️");
}

/**
 * The emoji in a text, in order.
 */
function emojiIn(text: unknown): string[] {
    return typeof text === "string" ? (qualifyEmoji(text).match(emojiPattern()) ?? []) : [];
}

function emojiInList(list: unknown): string[] {
    return Array.isArray(list) ? list.flatMap(emojiIn) : [];
}

/**
 * The emoji of a text made of emoji alone, else none.
 */
function emojiOnlyIn(text: unknown): string[] {
    if (typeof text !== "string" || qualifyEmoji(text).replace(emojiPattern(), "").trim() !== "") return [];
    return emojiIn(text);
}

/**
 * An emoji without its presentation selector and skin tone, for comparing: 👍🏽 matches 👍 and ❤️ matches ❤.
 */
export function normalizeEmoji(emoji: string): string {
    return emoji.replace(SKIN_TONE_OR_PRESENTATION, "");
}

/**
 * The emoji of a sticker, without repeats and at most {@link MAX_STICKER_EMOJI}. Read from the first place that has
 * any: Telement's own list in `info`, a sticker bridged by mautrix, maunium's Telegram importer, then the body when it
 * is only emoji.
 */
export function readStickerEmoji(sticker: StickerLike): string[] {
    const info = isRecord(sticker.info) ? sticker.info : {};
    const bridged = info[BRIDGED_STICKER_FIELD];
    const telegram = sticker[TELEGRAM_STICKER_FIELD] ?? info[TELEGRAM_STICKER_FIELD];
    const sources: Array<() => string[]> = [
        () => emojiInList(info[STICKER_EMOJI_FIELD]),
        () => (isRecord(bridged) ? emojiIn(bridged.emoji) : []),
        () => (isRecord(telegram) ? emojiInList(telegram.emoticons) : []),
        () => emojiOnlyIn(sticker.body),
    ];
    for (const source of sources) {
        const emoji = source();
        if (emoji.length > 0) return [...new Set(emoji)].slice(0, MAX_STICKER_EMOJI);
    }
    return [];
}

/**
 * Whether a sticker with these emoji matches an emoji the user typed or searched for.
 */
export function stickerMatchesEmoji(stickerEmoji: string[], emoji: string): boolean {
    const wanted = normalizeEmoji(emoji);
    return stickerEmoji.some((candidate) => normalizeEmoji(candidate) === wanted);
}

/**
 * The emoji in a list of texts as a sticker keeps them: emoji only, without repeats, at most {@link MAX_STICKER_EMOJI}.
 * Anything but a list of texts has none.
 */
export function stickerEmojiList(list: unknown): string[] {
    return [...new Set(emojiInList(list))].slice(0, MAX_STICKER_EMOJI);
}

/**
 * A pack image with these emoji: the list in `info` and the first emoji as the body, which other clients show as the
 * sticker's text. Without emoji, the list goes and the body stays.
 */
export function withStickerEmoji<T extends { body?: string; info?: ImageInfo }>(image: T, emoji: string[]): T {
    const list = stickerEmojiList(emoji);
    const info = omit(image.info ?? {}, STICKER_EMOJI_FIELD);
    if (list.length === 0) return { ...image, info };
    return { ...image, body: list[0], info: { ...info, [STICKER_EMOJI_FIELD]: list } };
}
