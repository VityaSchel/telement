/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { type ImagePackContent, type ImagePackImage } from "./imagePackEvents";
import { applyPackEdits, type PackEdits } from "./packEdits";

const image = (code: string, emoji: string, order: number, extra: object = {}): ImagePackImage => ({
    "url": `mxc://example.org/${code}`,
    "body": emoji,
    "info": { "w": 256, "h": 256, "dev.hloth.telement.emoji": [emoji] },
    "fi.mau.msc4389.order": order,
    ...extra,
});

const OPENED: ImagePackContent = {
    "images": {
        grinning: image("grinning", "😀", 0, { "org.example.image": "kept" }),
        joy: image("joy", "😂", 1),
        sob: image("sob", "😭", 2),
    },
    "pack": { "display_name": "Moods", "usage": ["sticker"], "org.example.pack": "kept" },
    "org.example.top": "kept",
};

const BEFORE: PackEdits["before"] = {
    name: "Moods",
    emoji: { grinning: ["😀"], joy: ["😂"], sob: ["😭"] },
};

const kept = (code: string, emoji: string[]) => ({
    shortcode: code,
    url: `mxc://example.org/${code}`,
    info: { w: 256, h: 256 },
    emoji,
});

const order = (content: ImagePackContent): string[] =>
    Object.entries(content.images!)
        .sort(([, a], [, b]) => (a["fi.mau.msc4389.order"] ?? 0) - (b["fi.mau.msc4389.order"] ?? 0))
        .map(([code]) => code);

describe("applyPackEdits", () => {
    it("leaves a pack as it is when nothing changed, but for its order numbers", () => {
        const edits: PackEdits = {
            before: BEFORE,
            name: "Moods",
            stickers: [kept("grinning", ["😀"]), kept("joy", ["😂"]), kept("sob", ["😭"])],
        };

        expect(applyPackEdits(OPENED, edits)).toEqual(OPENED);
    });

    it("renames, changes the icon, reorders, removes, sets emoji and adds stickers, keeping what it doesn't know", () => {
        const edits: PackEdits = {
            before: BEFORE,
            name: "Work moods",
            avatarUrl: "mxc://example.org/icon",
            stickers: [
                kept("sob", ["😭"]),
                { url: "mxc://example.org/new", info: { w: 256, h: 200 }, emoji: ["😴", "💤"] },
                kept("grinning", ["😃", "😀"]),
            ],
        };

        const content = applyPackEdits(OPENED, edits);

        expect(order(content)).toEqual(["sob", "sleeping", "grinning"]);
        expect(content.images!.joy).toBeUndefined();
        expect(content.images!.grinning).toEqual({
            "url": "mxc://example.org/grinning",
            "body": "😃",
            "info": { "w": 256, "h": 256, "dev.hloth.telement.emoji": ["😃", "😀"] },
            "fi.mau.msc4389.order": 2,
            "org.example.image": "kept",
        });
        expect(content.images!.sleeping).toEqual({
            "url": "mxc://example.org/new",
            "body": "😴",
            "info": { "w": 256, "h": 200, "dev.hloth.telement.emoji": ["😴", "💤"] },
            "fi.mau.msc4389.order": 1,
        });
        expect(content.pack).toEqual({
            "display_name": "Work moods",
            "avatar_url": "mxc://example.org/icon",
            "usage": ["sticker"],
            "org.example.pack": "kept",
        });
        expect(content["org.example.top"]).toBe("kept");
    });

    it("drops the icon when the editor takes it away", () => {
        const opened = { ...OPENED, pack: { ...OPENED.pack, avatar_url: "mxc://example.org/old" } };
        const edits: PackEdits = {
            before: { ...BEFORE, avatarUrl: "mxc://example.org/old" },
            name: "Moods",
            stickers: [kept("grinning", ["😀"])],
        };

        expect(applyPackEdits(opened, edits).pack).not.toHaveProperty("avatar_url");
    });

    it("keeps another device's changes the editor didn't touch, and wins on what it did", () => {
        // Meanwhile another device renamed the pack, added a sticker, removed one and changed another's emoji
        const newer: ImagePackContent = {
            images: {
                grinning: image("grinning", "🙂", 0),
                joy: image("joy", "😂", 1),
                cat: image("cat", "🐱", 3),
            },
            pack: { display_name: "Faces", usage: ["sticker"] },
        };
        const edits: PackEdits = {
            before: BEFORE,
            name: "Moods",
            stickers: [kept("joy", ["😂", "🤣"]), kept("grinning", ["😀"]), kept("sob", ["😭"])],
        };

        const content = applyPackEdits(newer, edits);

        // The name the editor didn't change and the other device's emoji stay; the editor's order goes first
        expect(content.pack!.display_name).toBe("Faces");
        expect(content.images!.grinning.body).toBe("🙂");
        expect(content.images!.joy.info).toMatchObject({ "dev.hloth.telement.emoji": ["😂", "🤣"] });
        // A sticker removed elsewhere that the editor didn't change stays removed
        expect(content.images!.sob).toBeUndefined();
        expect(order(content)).toEqual(["joy", "grinning", "cat"]);
    });

    it("brings back a sticker removed elsewhere when the editor changed it", () => {
        const newer: ImagePackContent = { images: { grinning: image("grinning", "😀", 0) }, pack: OPENED.pack };
        const edits: PackEdits = {
            before: BEFORE,
            name: "Moods",
            stickers: [kept("grinning", ["😀"]), kept("sob", ["😢"])],
        };

        const content = applyPackEdits(newer, edits);

        expect(content.images!.sob).toMatchObject({ url: "mxc://example.org/sob", body: "😢" });
        expect(order(content)).toEqual(["grinning", "sob"]);
    });

    it("names new stickers by their first emoji without taking a shortcode in use, or makes one up", () => {
        const edits: PackEdits = {
            before: BEFORE,
            name: "Moods",
            stickers: [
                kept("grinning", ["😀"]),
                kept("joy", ["😂"]),
                { url: "mxc://example.org/a", info: {}, emoji: ["😂"] },
                { url: "mxc://example.org/b", info: {}, emoji: [] },
            ],
        };

        const content = applyPackEdits(OPENED, edits);

        expect(Object.keys(content.images!)).toEqual(expect.arrayContaining(["grinning", "joy_2"]));
        const unnamed = Object.entries(content.images!).find(([, value]) => value.url === "mxc://example.org/b")!;
        expect(unnamed[0]).toMatch(/^sticker_[a-z0-9]{6}$/);
        expect(unnamed[1]).not.toHaveProperty("body");
    });
});
