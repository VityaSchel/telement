/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, describe, expect, it } from "vitest";

import SdkConfig from "../../SdkConfig";
import { giphyApiKey } from "./giphyConfig";

describe("giphyApiKey", () => {
    afterEach(() => {
        SdkConfig.reset();
    });

    it("is the key in the config's giphy section", () => {
        SdkConfig.put({ giphy: { api_key: " test-key " } });
        expect(giphyApiKey()).toBe("test-key");
    });

    it.each([
        ["no giphy section", {}],
        ["no key", { giphy: {} }],
        ["an empty key", { giphy: { api_key: "  " } }],
    ])("is undefined with %s", (_, config) => {
        SdkConfig.put(config);
        expect(giphyApiKey()).toBeUndefined();
    });
});
