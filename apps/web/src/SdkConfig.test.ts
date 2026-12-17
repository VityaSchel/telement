/*
Copyright 2024 New Vector Ltd.
Copyright 2022 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { describe, it, expect, beforeEach } from "vitest";

import SdkConfig, { DEFAULTS } from "./SdkConfig";

describe("SdkConfig", () => {
    describe("with default values", () => {
        it("should return the default config", () => {
            expect(SdkConfig.get()).toEqual(DEFAULTS);
        });

        it("has no issue tracker, which would be Element's", () => {
            expect(SdkConfig.get()).not.toHaveProperty("feedback");
        });
    });

    describe("with custom values", () => {
        beforeEach(() => {
            SdkConfig.put({
                branding: {
                    logo_link_url: "https://logo",
                },
            });
        });

        it("should return the custom config", () => {
            const customConfig = JSON.parse(JSON.stringify(DEFAULTS));
            customConfig.branding.logo_link_url = "https://logo";
            expect(SdkConfig.get()).toEqual(customConfig);
        });

        it("should allow overriding individual fields of sub-objects", () => {
            const branding = SdkConfig.getObject("branding");
            expect(branding.get("logo_link_url")).toMatchInlineSnapshot(`"https://logo"`);
            expect(branding.get("auth_header_logo_url")).toMatchInlineSnapshot(
                `"themes/element/img/logos/element-logo.svg"`,
            );
        });
    });
});
