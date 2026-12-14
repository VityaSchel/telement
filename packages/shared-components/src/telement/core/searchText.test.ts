/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { normalizeSearchText, searchWords } from "./searchText";

describe("search text", () => {
    it("is compared in lower case and without accents, whatever the locale", () => {
        expect(normalizeSearchText("São Paulo")).toBe("sao paulo");
        expect(normalizeSearchText("IMAGE")).toBe("image");
    });

    it("is split into words at anything but letters and digits", () => {
        expect(searchWords("America/Argentina/Buenos_Aires")).toEqual(["america", "argentina", "buenos", "aires"]);
        expect(searchWords("  ")).toEqual([]);
    });
});
