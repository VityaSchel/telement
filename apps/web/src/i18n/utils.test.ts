/*
Copyright 2024 New Vector Ltd.
Copyright 2022 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect } from "vitest";
import fetchMock from "@fetch-mock/vitest";

import { getAllLanguagesWithLabels, getSortedLanguagesWithLabels } from "./utils";

describe("getAllLanguagesWithLabels", () => {
    it("should handle unknown language sanely", async () => {
        fetchMock.modifyRoute("languages", {
            response: {
                en: "en_EN.json",
                de: "de_DE.json",
                qq: "qq.json",
            },
        });
        await expect(getAllLanguagesWithLabels()).resolves.toMatchInlineSnapshot(`
                [
                  {
                    "label": "English",
                    "labelInTargetLanguage": "English",
                    "value": "en",
                  },
                  {
                    "label": "German",
                    "labelInTargetLanguage": "Deutsch",
                    "value": "de",
                  },
                  {
                    "label": "qq",
                    "labelInTargetLanguage": "qq",
                    "value": "qq",
                  },
                ]
            `);
    });
});

describe("getSortedLanguagesWithLabels", () => {
    it("sorts the languages by their own names", async () => {
        fetchMock.modifyRoute("languages", {
            response: { en: "en_EN.json", de: "de_DE.json", cs: "cs.json" },
        });
        const languages = await getSortedLanguagesWithLabels();
        expect(languages.map(({ labelInTargetLanguage }) => labelInTargetLanguage)).toEqual([
            "čeština",
            "Deutsch",
            "English",
        ]);
    });

    it("offers English alone when the list can't be loaded", async () => {
        fetchMock.modifyRoute("languages", { response: 500 });
        await expect(getSortedLanguagesWithLabels()).resolves.toEqual([
            { value: "en", label: "English", labelInTargetLanguage: "English" },
        ]);
    });
});
