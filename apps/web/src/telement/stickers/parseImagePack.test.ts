/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";
import { MatrixEvent } from "matrix-js-sdk/src/matrix";

import { ImagePackEventType } from "./imagePackEvents";
import {
    isStickerImage,
    isValidShortcode,
    parseImagePackContent,
    parseImagePackEvent,
    pickPackCopy,
} from "./parseImagePack";

const packEvent = (type: string, content: object, ts: number): MatrixEvent =>
    new MatrixEvent({
        type,
        state_key: "cats",
        content,
        origin_server_ts: ts,
        event_id: `$${type}-${ts}`,
        room_id: "!room:example.org",
        sender: "@alice:example.org",
    });

describe("parseImagePackContent", () => {
    it("reads a stable pack as the spec shows it", () => {
        const pack = parseImagePackContent({
            images: {
                cat_wave: {
                    url: "mxc://example.org/abc",
                    body: "a waving cat",
                    info: { mimetype: "image/webp", w: 256, h: 256, size: 48400 },
                },
            },
            pack: {
                display_name: "Cats",
                avatar_url: "mxc://example.org/def",
                usage: ["sticker"],
                attribution: "drawn by @alice:example.org",
            },
        });

        expect(pack).toMatchObject({
            displayName: "Cats",
            avatarUrl: "mxc://example.org/def",
            usage: ["sticker"],
            attribution: "drawn by @alice:example.org",
            images: [
                {
                    shortcode: "cat_wave",
                    url: "mxc://example.org/abc",
                    body: "a waving cat",
                    info: { mimetype: "image/webp", w: 256, h: 256, size: 48400 },
                    order: 0,
                    emoji: [],
                },
            ],
        });
        expect(isStickerImage(pack!.images[0], pack!)).toBe(true);
    });

    it("reads a pack without a `pack` part as one for every usage, with nothing to name it", () => {
        const pack = parseImagePackContent({ images: { cat: { url: "mxc://example.org/cat" } } })!;

        expect(pack).toMatchObject({ displayName: undefined, avatarUrl: undefined, usage: [], attribution: undefined });
        expect(pack.images[0].info).toEqual({});
        expect(isStickerImage(pack.images[0], pack)).toBe(true);
    });

    it("lets an unstable copy's per-image usage override the pack's", () => {
        const pack = parseImagePackContent({
            images: {
                blob: { url: "mxc://example.org/blob", usage: ["emoticon"] },
                cat: { url: "mxc://example.org/cat", usage: ["sticker"] },
                dog: { url: "mxc://example.org/dog", usage: [] },
            },
            pack: { usage: ["emoticon"] },
        })!;

        expect(pack.images.map((image) => [image.shortcode, isStickerImage(image, pack)])).toEqual([
            ["blob", false],
            ["cat", true],
            ["dog", false],
        ]);
    });

    it("offers an image of an emoticon-only pack as no sticker", () => {
        const pack = parseImagePackContent({
            images: { blob: { url: "mxc://example.org/blob" } },
            pack: { usage: ["emoticon"] },
        })!;

        expect(isStickerImage(pack.images[0], pack)).toBe(false);
    });

    it("reads a pack with no images as empty, and content without images as deleted", () => {
        expect(parseImagePackContent({ images: {}, pack: { display_name: "Empty" } })).toMatchObject({
            displayName: "Empty",
            images: [],
        });
        expect(parseImagePackContent({})).toBeNull();
        expect(parseImagePackContent({ pack: { display_name: "Gone" } })).toBeNull();
        expect(parseImagePackContent({ images: [] })).toBeNull();
        expect(parseImagePackContent(null)).toBeNull();
    });

    it("keeps images with malformed shortcodes and skips those it can't show", () => {
        const pack = parseImagePackContent({
            images: {
                ":cat wave:": { url: "mxc://example.org/cat" },
                "http": { url: "https://example.org/cat.png" },
                "nourl": { body: "no image" },
                "text": "mxc://example.org/text",
            },
        })!;

        expect(pack.images.map((image) => image.shortcode)).toEqual([":cat wave:"]);
    });

    it("orders images by MSC4389's order, then by shortcode", () => {
        const pack = parseImagePackContent({
            images: {
                b: { "url": "mxc://example.org/b", "fi.mau.msc4389.order": 1 },
                a: { "url": "mxc://example.org/a", "fi.mau.msc4389.order": 1 },
                z: { url: "mxc://example.org/z" },
                y: { "url": "mxc://example.org/y", "fi.mau.msc4389.order": -1 },
                x: { "url": "mxc://example.org/x", "fi.mau.msc4389.order": "first" },
            },
        })!;

        expect(pack.images.map((image) => image.shortcode)).toEqual(["y", "x", "z", "a", "b"]);
    });

    it("keeps keys it doesn't know in the pack, its images and their info", () => {
        const content = {
            "images": {
                cat: {
                    "url": "mxc://example.org/cat",
                    "info": { "mimetype": "image/png", "org.example.extra": 1 },
                    "org.example.image": true,
                },
            },
            "pack": { "display_name": "Cats", "org.example.pack": "kept" },
            "org.example.top": [1, 2],
        };

        const pack = parseImagePackContent(content)!;

        expect(pack.content).toEqual(content);
        expect(pack.images[0].content).toEqual(content.images.cat);
        expect(pack.images[0].info).toEqual({ "mimetype": "image/png", "org.example.extra": 1 });
    });

    it("reads the pack a copy was made from, ignoring a malformed source", () => {
        const copy = (source: unknown) =>
            parseImagePackContent({ images: {}, pack: { "dev.hloth.telement.source": source } })?.copiedFrom;

        expect(copy({ room_id: "!hikes:example.org", state_key: "trail" })).toEqual({
            roomId: "!hikes:example.org",
            stateKey: "trail",
        });
        expect(copy({ room_id: "!hikes:example.org" })).toBeUndefined();
        expect(copy("!hikes:example.org")).toBeUndefined();
        expect(parseImagePackContent({ images: {} })?.copiedFrom).toBeUndefined();
    });

    it("reads where a copy of a shared pack says to join its original and its snapshot", () => {
        const copy = (source: object) =>
            parseImagePackContent({ images: {}, pack: { "dev.hloth.telement.source": source } })?.copiedFrom;
        const original = { room_id: "!hikes:example.org", state_key: "trail" };

        expect(
            copy({ ...original, "via": ["example.org", 7], "dev.hloth.telement.snapshot": "mxc://example.org/s" }),
        ).toEqual({
            roomId: "!hikes:example.org",
            stateKey: "trail",
            via: ["example.org"],
            snapshot: "mxc://example.org/s",
        });
        expect(
            copy({ ...original, "via": "example.org", "dev.hloth.telement.snapshot": "https://example.org/s" }),
        ).toEqual({
            roomId: "!hikes:example.org",
            stateKey: "trail",
            via: [],
        });
    });

    it("reads a shared pack's snapshot, ignoring one that isn't media", () => {
        const snapshot = (value: unknown) =>
            parseImagePackContent({ images: {}, pack: { "dev.hloth.telement.snapshot": value } })?.snapshot;

        expect(snapshot({ url: "mxc://example.org/s", via: ["example.org", null] })).toEqual({
            url: "mxc://example.org/s",
            via: ["example.org"],
        });
        expect(snapshot({ url: "https://example.org/s", via: [] })).toBeUndefined();
        expect(snapshot("mxc://example.org/s")).toBeUndefined();
    });

    it("reads each image's emoji", () => {
        const pack = parseImagePackContent({
            images: {
                cat: { url: "mxc://example.org/cat", body: "😺", info: { "dev.hloth.telement.emoji": ["😺", "👋"] } },
                dog: { url: "mxc://example.org/dog", body: "🐶" },
            },
        })!;

        expect(pack.images.map((image) => image.emoji)).toEqual([["😺", "👋"], ["🐶"]]);
    });

    it("reads the legacy personal pack of im.ponies.user_emotes the same way", () => {
        const pack = parseImagePackContent({
            images: { party: { url: "mxc://example.org/party", usage: ["sticker"] } },
            pack: { display_name: "My emotes", usage: ["emoticon"] },
        })!;

        expect(pack.displayName).toBe("My emotes");
        expect(isStickerImage(pack.images[0], pack)).toBe(true);
    });
});

describe("isValidShortcode", () => {
    it.each(["cat", "cat_wave-2", "A".repeat(100)])("accepts %s", (shortcode) => {
        expect(isValidShortcode(shortcode)).toBe(true);
    });

    it.each(["", ":cat:", "cat wave", "cat/pack", "😺", "A".repeat(101)])("rejects %j", (shortcode) => {
        expect(isValidShortcode(shortcode)).toBe(false);
    });
});

describe("pickPackCopy", () => {
    const stable = packEvent(ImagePackEventType.Stable, { images: {} }, 1000);
    const unstable = packEvent(ImagePackEventType.Unstable, { images: {} }, 2000);

    it("reads the newer copy, so an edit from a client that knows only one name wins", () => {
        expect(pickPackCopy(stable, unstable)).toBe(unstable);
        expect(pickPackCopy(packEvent(ImagePackEventType.Stable, {}, 3000), unstable)?.getTs()).toBe(3000);
    });

    it("prefers the stable copy when both are as old", () => {
        const sameAge = packEvent(ImagePackEventType.Unstable, { images: {} }, 1000);

        expect(pickPackCopy(stable, sameAge)).toBe(stable);
    });

    it("reads the only copy there is", () => {
        expect(pickPackCopy(stable, undefined)).toBe(stable);
        expect(pickPackCopy(null, unstable)).toBe(unstable);
        expect(pickPackCopy(undefined, null)).toBeUndefined();
    });

    it("lets a newer deleted copy delete the pack", () => {
        const deleted = packEvent(ImagePackEventType.Unstable, {}, 2000);

        expect(parseImagePackEvent(pickPackCopy(stable, deleted)!)).toBeNull();
    });
});

describe("parseImagePackEvent", () => {
    it("reads an event's pack once", () => {
        const event = packEvent(ImagePackEventType.Stable, { images: { cat: { url: "mxc://example.org/cat" } } }, 1);

        expect(parseImagePackEvent(event)).toBe(parseImagePackEvent(event));
        expect(parseImagePackEvent(event)?.images).toHaveLength(1);
    });

    it("reads a redacted pack as deleted", () => {
        const event = packEvent(ImagePackEventType.Stable, { images: { cat: { url: "mxc://example.org/cat" } } }, 1);
        parseImagePackEvent(event);

        event.makeRedacted(
            new MatrixEvent({
                type: "m.room.redaction",
                redacts: event.getId(),
                content: {},
                sender: "@mod:example.org",
            }),
            { getVersion: () => "10" } as Parameters<MatrixEvent["makeRedacted"]>[1],
        );

        expect(parseImagePackEvent(event)).toBeNull();
    });
});
