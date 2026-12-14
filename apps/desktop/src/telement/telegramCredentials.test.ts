/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { telegramCredentials } from "./telegramCredentials.js";

const HASH = "0123456789abcdef0123456789abcdef";

describe("telegramCredentials", () => {
    it("reads the API ID and hash from the config", () => {
        expect(telegramCredentials({ telegram_api_id: 12345, telegram_api_hash: HASH })).toEqual({
            apiId: 12345,
            apiHash: HASH,
        });
        expect(telegramCredentials({ telegram_api_id: "12345", telegram_api_hash: HASH })?.apiId).toBe(12345);
    });

    it("has none without both or with malformed ones", () => {
        expect(telegramCredentials({})).toBeNull();
        expect(telegramCredentials(undefined)).toBeNull();
        expect(telegramCredentials({ telegram_api_id: 12345 })).toBeNull();
        expect(telegramCredentials({ telegram_api_id: 0, telegram_api_hash: HASH })).toBeNull();
        expect(telegramCredentials({ telegram_api_id: "12x", telegram_api_hash: HASH })).toBeNull();
        expect(telegramCredentials({ telegram_api_id: 12345, telegram_api_hash: "short" })).toBeNull();
    });
});
