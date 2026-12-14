/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { animatedFlags, readAnimatedFlag } from "./animatedFlags";

describe("animated flags", () => {
    it("are read from the stable flag first, else from MSC4230's", () => {
        expect(readAnimatedFlag({ "is_animated": false, "org.matrix.msc4230.is_animated": true })).toBe(false);
        expect(readAnimatedFlag({ "org.matrix.msc4230.is_animated": true })).toBe(true);
        expect(readAnimatedFlag({ mimetype: "image/gif" })).toBeUndefined();
    });

    it("are both written", () => {
        expect(animatedFlags(true)).toEqual({ "is_animated": true, "org.matrix.msc4230.is_animated": true });
        expect(animatedFlags(false)).toEqual({ "is_animated": false, "org.matrix.msc4230.is_animated": false });
    });
});
