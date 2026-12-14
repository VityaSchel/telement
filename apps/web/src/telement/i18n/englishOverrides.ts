/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { set } from "lodash";
import { KEY_SEPARATOR, registerTranslations } from "@element-hq/web-shared-components";
import { type Translation } from "matrix-web-i18n";

// Not named like this module, which webpack would then load in its place (webpackResolution.test.ts)
import englishOverrides from "./overrides.en.json";

/** Telement's English for one upstream translation key. */
export interface EnglishOverride {
    /** Upstream's English the override was written against; englishOverrides.test.ts fails when upstream changes it. */
    upstream: Translation;
    /** The English Telement shows instead: sentence case, wording or punctuation. */
    telement: Translation;
}

/**
 * Telement's English for upstream strings, by translation key. Kept out of en_EN.json, which every upstream merge
 * replaces.
 */
export const ENGLISH_OVERRIDES: Readonly<Record<string, EnglishOverride>> = englishOverrides;

/**
 * Registers {@link ENGLISH_OVERRIDES} over the English of apps/web and shared-components. Call it after every
 * registration of en_EN.json, which brings back upstream's text.
 */
export function registerEnglishOverrides(): void {
    const translations = {};
    for (const [key, { telement }] of Object.entries(ENGLISH_OVERRIDES)) {
        set(translations, key.split(KEY_SEPARATOR), telement);
    }
    registerTranslations("en", translations);
}
