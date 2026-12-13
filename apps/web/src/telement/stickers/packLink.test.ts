/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { buildPackLink, parsePackLink, readPackLinkSnapshot } from "./packLink";

const SNAPSHOT = "mxc://example.org/snapshot";

describe("pack links", () => {
    it("links to a shared pack's room on matrix.to, naming its snapshot after the servers to join through", () => {
        const link = buildPackLink({
            roomId: "!moods:example.org",
            via: ["example.org", "other.org"],
            snapshot: SNAPSHOT,
        });

        expect(link).toBe(
            "https://matrix.to/#/!moods:example.org?via=example.org&via=other.org" +
                "&dev.hloth.telement.snapshot=mxc%3A%2F%2Fexample.org%2Fsnapshot",
        );
        expect(parsePackLink(link)).toEqual({
            roomId: "!moods:example.org",
            via: ["example.org", "other.org"],
            snapshot: SNAPSHOT,
        });
    });

    it("links to a pack without servers to join through", () => {
        const link = buildPackLink({ roomId: "!moods:example.org", via: [], snapshot: SNAPSHOT });

        expect(link).toBe(
            "https://matrix.to/#/!moods:example.org?dev.hloth.telement.snapshot=mxc%3A%2F%2Fexample.org%2Fsnapshot",
        );
        expect(parsePackLink(link)).toEqual({ roomId: "!moods:example.org", via: [], snapshot: SNAPSHOT });
    });

    it.each([
        ["a room link without a snapshot", "https://matrix.to/#/!moods:example.org?via=example.org"],
        ["an event link", `https://matrix.to/#/!moods:example.org/$event?dev.hloth.telement.snapshot=${SNAPSHOT}`],
        ["an alias link", `https://matrix.to/#/#moods:example.org?dev.hloth.telement.snapshot=${SNAPSHOT}`],
        ["a snapshot that isn't media", "https://matrix.to/#/!moods:example.org?dev.hloth.telement.snapshot=https://x"],
        ["a user link", "https://matrix.to/#/@ana:example.org"],
        ["another website", "https://example.org/#/!moods:example.org?dev.hloth.telement.snapshot=mxc://x/y"],
        ["something that isn't a link", "%E0%A4%A"],
    ])("reads no pack from %s", (_, url) => {
        expect(parsePackLink(url)).toBeNull();
    });

    it("reads the snapshot from a link's query, as the app's routes pass it", () => {
        expect(readPackLinkSnapshot({ "via": "example.org", "dev.hloth.telement.snapshot": SNAPSHOT })).toBe(SNAPSHOT);
        expect(readPackLinkSnapshot({ "dev.hloth.telement.snapshot": ["mxc://a/b", "mxc://c/d"] })).toBeUndefined();
        expect(readPackLinkSnapshot(new URLSearchParams("dev.hloth.telement.snapshot=ftp://x"))).toBeUndefined();
        expect(readPackLinkSnapshot(undefined)).toBeUndefined();
    });
});
