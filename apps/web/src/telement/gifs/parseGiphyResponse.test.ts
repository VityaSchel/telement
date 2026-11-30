/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { GIPHY_FIELDS, parseGiphyResponse } from "./parseGiphyResponse";

const media = (id: string, file: string): string =>
    `https://media1.giphy.com/media/v1.Y2lkPTc5/${id}/${file}?cid=790b7611&ep=v1_gifs_search&rid=${file}&ct=g`;

describe("parseGiphyResponse", () => {
    it("reads a GIF's renditions, whose numbers come as strings, keeping their URLs exactly", () => {
        const { gifs } = parseGiphyResponse({
            data: [
                {
                    type: "gif",
                    id: "abc",
                    title: "Happy Dance GIF by Foo",
                    alt_text: "A cat dancing",
                    username: "foo",
                    images: {
                        fixed_height: {
                            url: media("abc", "200.gif"),
                            width: "356",
                            height: "200",
                            size: "134033",
                            webp: media("abc", "200.webp"),
                        },
                        fixed_height_still: { url: media("abc", "200_s.gif"), width: "356", height: "200" },
                        original: { url: media("abc", "giphy.gif"), width: 480, height: 270, size: 1843200 },
                    },
                    analytics: {
                        onsent: { url: "https://giphy-analytics.giphy.com/v2/pingback_simple?action_type=SENT" },
                    },
                },
            ],
        });

        expect(gifs).toEqual([
            {
                id: "abc",
                title: "Happy Dance GIF by Foo",
                altText: "A cat dancing",
                username: "foo",
                images: {
                    fixed_height: {
                        url: media("abc", "200.gif"),
                        width: 356,
                        height: 200,
                        size: 134033,
                        webp: media("abc", "200.webp"),
                    },
                    fixed_height_still: { url: media("abc", "200_s.gif"), width: 356, height: 200 },
                    original: { url: media("abc", "giphy.gif"), width: 480, height: 270, size: 1843200 },
                },
                preview: {
                    url: media("abc", "200.gif"),
                    width: 356,
                    height: 200,
                    size: 134033,
                    webp: media("abc", "200.webp"),
                },
                still: { url: media("abc", "200_s.gif"), width: 356, height: 200 },
            },
        ]);
    });

    it("shows a GIF in the grid at its fixed height, else its fixed width, else its original size", () => {
        const image = (file: string): object => ({ url: media("x", file), width: "200", height: "100" });
        const { gifs } = parseGiphyResponse({
            data: [
                { id: "height", images: { fixed_height: image("200.gif"), fixed_width: image("200w.gif") } },
                { id: "width", images: { fixed_width: image("200w.gif"), fixed_width_still: image("200w_s.gif") } },
                { id: "original", images: { original: image("giphy.gif"), original_still: image("giphy_s.gif") } },
            ],
        });

        expect(gifs.map(({ id, preview, still }) => [id, preview.url, still?.url])).toEqual([
            ["height", media("x", "200.gif"), undefined],
            ["width", media("x", "200w.gif"), media("x", "200w_s.gif")],
            ["original", media("x", "giphy.gif"), media("x", "giphy_s.gif")],
        ]);
    });

    it("loads nothing that isn't on GIPHY's servers over HTTPS, and leaves out GIFs it can't show, in GIPHY's order", () => {
        const { gifs } = parseGiphyResponse({
            data: [
                { id: "first", images: { fixed_height: { url: media("1", "200.gif"), width: "1", height: "1" } } },
                {
                    id: "elsewhere",
                    images: { fixed_height: { url: "https://example.com/200.gif", width: "1", height: "1" } },
                },
                {
                    id: "plain",
                    images: { fixed_height: { url: "http://media.giphy.com/200.gif", width: "1", height: "1" } },
                },
                {
                    id: "lookalike",
                    images: { original: { url: "https://notgiphy.com/a.gif", width: "1", height: "1" } },
                },
                { id: "no size", images: { fixed_height: { url: media("4", "200.gif") } } },
                { id: "empty", images: { fixed_height: { url: "" } } },
                {
                    id: "last",
                    images: {
                        fixed_height: { url: "https://example.com/200.gif", width: "1", height: "1" },
                        original: {
                            url: "https://i.giphy.com/last.gif",
                            width: "1",
                            height: "1",
                            webp: "https://example.com/last.webp",
                        },
                    },
                },
                { images: { fixed_height: { url: media("6", "200.gif"), width: "1", height: "1" } } },
                "not a GIF",
            ],
        });

        expect(gifs.map(({ id, preview }) => [id, preview])).toEqual([
            ["first", { url: media("1", "200.gif"), width: 1, height: 1 }],
            ["last", { url: "https://i.giphy.com/last.gif", width: 1, height: 1 }],
        ]);
    });

    it("reads the status, response ID and paging, if the response has them", () => {
        expect(
            parseGiphyResponse({
                data: [],
                pagination: { total_count: 1200, count: 50, offset: 100 },
                meta: { status: 200, msg: "OK", response_id: "" },
            }),
        ).toEqual({ gifs: [], status: 200, responseId: "", offset: 100, count: 50, totalCount: 1200 });

        expect(parseGiphyResponse({ meta: { status: "401", msg: "Unauthorized" } })).toEqual({ gifs: [], status: 401 });
        expect(parseGiphyResponse("<html>")).toEqual({ gifs: [] });
    });

    it("asks GIPHY only for the fields it reads", () => {
        expect(GIPHY_FIELDS).toBe(
            "id,title,alt_text,username,images.fixed_height,images.fixed_height_still,images.fixed_width," +
                "images.fixed_width_still,images.original,images.original_still,images.downsized_medium,images.downsized",
        );
    });
});
