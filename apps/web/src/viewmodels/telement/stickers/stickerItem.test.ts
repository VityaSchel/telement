/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventType, type MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";

import { type ImagePack, ImagePackSource } from "../../../telement/stickers/ImagePackStore";
import {
    makeRoom,
    setUpStickerTestClient,
    stateEvent,
    type StickerTestClient,
} from "../../../telement/stickers/__mocks__/stickerTestClient";
import { packIcon, stickerItem } from "./stickerItem";

let test: StickerTestClient;
let client: MatrixClient;

beforeEach(() => {
    test = setUpStickerTestClient();
    client = test.client;
    // oxlint-disable-next-line no-restricted-properties -- the stub client's media URLs, named after what they show
    vi.mocked(client.mxcUrlToHttp).mockImplementation((mxc) => mxc.replace("mxc://", "https://"));
});

describe("stickerItem", () => {
    it("shows a still sticker as its image, named by its emoji", () => {
        const item = stickerItem(client, "cat", {
            url: "mxc://example.org/cat",
            body: "😺",
            info: { "mimetype": "image/webp", "is_animated": false, "dev.hloth.telement.emoji": ["😺", "👋"] },
        });

        expect(item).toEqual({ id: "cat", src: "https://example.org/cat", stillSrc: undefined, label: "😺 👋" });
        // A GIF that MSC4230's flag says doesn't move is still too
        expect(
            stickerItem(client, "gift", {
                url: "mxc://example.org/gift",
                body: "🎁",
                info: { "org.matrix.msc4230.is_animated": false, "mimetype": "image/gif" },
            }).stillSrc,
        ).toBeUndefined();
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

describe("packIcon", () => {
    const ROOM = "!pets:example.org";

    const pack = (avatarUrl: string, ownIcon?: string): ImagePack => ({
        key: "pets",
        source: ImagePackSource.Room,
        roomId: ROOM,
        stateKey: "",
        own: false,
        name: "Pets",
        avatarUrl,
        stickers: [],
        content: { images: {}, pack: ownIcon ? { avatar_url: ownIcon } : {} },
        event: new MatrixEvent(),
    });

    beforeEach(() => {
        makeRoom(test, ROOM, {
            state: [stateEvent(ROOM, EventType.RoomAvatar, "", { url: "mxc://example.org/pets" })],
        });
    });

    it("draws the room's avatar that a pack without an icon of its own takes round, as avatars are", () => {
        expect(packIcon(client, pack("mxc://example.org/pets"))).toEqual({
            src: "https://example.org/pets",
            round: true,
        });
    });

    it("draws a pack's own icon and its first sticker square, even when the icon is its room's avatar", () => {
        expect(packIcon(client, pack("mxc://example.org/pets", "mxc://example.org/pets")).round).toBe(false);
        expect(packIcon(client, pack("mxc://example.org/cat")).round).toBe(false);
    });
});
