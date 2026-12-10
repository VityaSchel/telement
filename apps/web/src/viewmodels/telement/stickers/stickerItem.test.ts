/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";

import { setUpStickerTestClient } from "../../../telement/stickers/__mocks__/stickerTestClient";
import { stickerItem } from "./stickerItem";

describe("stickerItem", () => {
    let client: MatrixClient;

    beforeEach(() => {
        client = setUpStickerTestClient().client;
        // oxlint-disable-next-line no-restricted-properties -- the stub client's media URLs, named after what they show
        vi.mocked(client.mxcUrlToHttp).mockImplementation((mxc, width) =>
            width ? `${mxc.replace("mxc://", "https://")}?thumb=${width}` : mxc.replace("mxc://", "https://"),
        );
    });

    it("shows a still sticker as its image, named by its emoji", () => {
        const item = stickerItem(client, "cat", {
            url: "mxc://example.org/cat",
            body: "😺",
            info: { "mimetype": "image/webp", "is_animated": false, "dev.hloth.telement.emoji": ["😺", "👋"] },
        });

        expect(item).toEqual({ id: "cat", src: "https://example.org/cat", stillSrc: undefined, label: "😺 👋" });
    });

    it("gives an animated image the still it carries, else the server's thumbnail of it", () => {
        const animated = { url: "mxc://example.org/gif", body: "", info: { mimetype: "image/gif" } };

        expect(
            stickerItem(client, "a", {
                ...animated,
                info: { ...animated.info, thumbnail_url: "mxc://example.org/still" },
            }).stillSrc,
        ).toBe("https://example.org/still");
        const thumbnail = new URL(stickerItem(client, "a", animated).stillSrc!);
        expect(thumbnail.pathname).toMatch(/\/thumbnail\/example\.org\/gif$/);
        expect(thumbnail.searchParams.get("width")).toBe("128");
    });

    it("plays a video sticker as a video, with the still it carries, or none as the server can't make one", () => {
        const video = { url: "mxc://example.org/dance", body: "💃", info: { mimetype: "video/webm" } };

        expect(
            stickerItem(client, "v", { ...video, info: { ...video.info, thumbnail_url: "mxc://example.org/still" } }),
        ).toEqual({
            id: "v",
            src: "https://example.org/dance",
            stillSrc: "https://example.org/still",
            video: true,
            label: "💃",
        });
        expect(stickerItem(client, "v", video)).toMatchObject({ stillSrc: undefined, video: true });
        // A thumbnail that is the video itself isn't a still
        expect(
            stickerItem(client, "v", { ...video, info: { ...video.info, thumbnail_url: video.url } }).stillSrc,
        ).toBeUndefined();
    });
});
