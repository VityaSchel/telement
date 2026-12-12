/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";
import { type ISearchResults, MatrixEvent, type SearchResult } from "matrix-js-sdk/src/matrix";

import { type SearchInfo } from "../../Searching";
import { searchHighlights, searchHitEvents, searchHitIndex } from "./searchHits";

describe("searchHits", () => {
    const result = (eventId: string): SearchResult =>
        ({ context: { getEvent: () => new MatrixEvent({ event_id: eventId }) } }) as unknown as SearchResult;
    const results: ISearchResults = { results: [result("$newer"), result("$older")], highlights: ["pizzas"] };
    const search = (roomId?: string): SearchInfo => ({
        searchId: 1,
        roomId,
        term: "pizza",
        promise: Promise.resolve(results),
        results,
    });

    it("lists the messages the search found, newest first", () => {
        expect(searchHitEvents(results).map((event) => event.getId())).toEqual(["$newer", "$older"]);
        expect(searchHitEvents(undefined)).toEqual([]);
    });

    it("finds a message among the results of a search of the room", () => {
        expect(searchHitIndex(search("!room:example.org"), "$older")).toBe(1);
        expect(searchHitIndex(search("!room:example.org"), "$elsewhere")).toBeUndefined();
        expect(searchHitIndex(search("!room:example.org"), undefined)).toBeUndefined();
    });

    it("has no steps for a search without its room, as while the room's alias is still being resolved", () => {
        expect(searchHitIndex(search(), "$older")).toBeUndefined();
    });

    it("marks what the server matched and the term itself, longest first", () => {
        expect(searchHighlights(results, "pizza")).toEqual(["pizzas", "pizza"]);
        expect(searchHighlights({ ...results, highlights: ["pizza"] }, "pizza")).toEqual(["pizza"]);
        expect(searchHighlights(undefined, "pizza")).toEqual(["pizza"]);
    });
});
