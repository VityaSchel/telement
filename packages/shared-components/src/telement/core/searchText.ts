/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/**
 * Text as a search compares it: in lower case and without accents, so that "sao paulo" finds "São Paulo". The case
 * isn't folded by the locale, under which a Turkish "I" would become a dotless "ı".
 */
export function normalizeSearchText(text: string): string {
    return text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
}

/**
 * The words of a text as a search compares them (see {@link normalizeSearchText}). Anything but letters and digits
 * separates words, so that "buenos aires" finds "America/Argentina/Buenos_Aires".
 */
export function searchWords(text: string): string[] {
    return normalizeSearchText(text)
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean);
}
