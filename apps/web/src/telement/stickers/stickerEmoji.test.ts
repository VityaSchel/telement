/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import {
    normalizeEmoji,
    readStickerEmoji,
    stickerEmojiList,
    stickerMatchesEmoji,
    withStickerEmoji,
} from "./stickerEmoji";

describe("readStickerEmoji", () => {
    it("reads Telement's own list first, without repeats", () => {
        expect(
            readStickerEmoji({
                body: "🐶",
                info: { "dev.hloth.telement.emoji": ["😺", "👋", "😺", "not emoji", 3] },
            }),
        ).toEqual(["😺", "👋"]);
    });

    it("keeps at most 20 emoji, as Telegram does", () => {
        const emoji = [..."😀😃😄😁😆😅😂🤣😊😇🙂🙃😉😌😍🥰😘😗😙😚😋"];

        expect(readStickerEmoji({ info: { "dev.hloth.telement.emoji": emoji } })).toEqual(emoji.slice(0, 20));
    });

    it("reads the emoji of a sticker bridged by mautrix", () => {
        expect(
            readStickerEmoji({
                body: "a sticker",
                info: { "fi.mau.bridged_sticker": { network: "telegram", id: "1", emoji: "🔥", pack_url: "" } },
            }),
        ).toEqual(["🔥"]);
    });

    it("reads the emoticons of maunium's Telegram importer, at the top or in info", () => {
        expect(readStickerEmoji({ "net.maunium.telegram.sticker": { emoticons: ["🎉", "🥳"] } })).toEqual(["🎉", "🥳"]);
        expect(readStickerEmoji({ info: { "net.maunium.telegram.sticker": { emoticons: ["🎉"] } } })).toEqual(["🎉"]);
    });

    it("reads a body of emoji alone, and nothing from a body with words", () => {
        expect(readStickerEmoji({ body: "👍🏽 ❤️" })).toEqual(["👍🏽", "❤️"]);
        expect(readStickerEmoji({ body: "cat 😺" })).toEqual([]);
        expect(readStickerEmoji({ body: "" })).toEqual([]);
        expect(readStickerEmoji({})).toEqual([]);
    });
});

describe("stickerMatchesEmoji", () => {
    it("matches emoji whatever their skin tone and presentation selector", () => {
        expect(normalizeEmoji("👍🏽")).toBe("👍");
        expect(normalizeEmoji("❤️")).toBe("❤");
        expect(stickerMatchesEmoji(["👍🏽"], "👍")).toBe(true);
        expect(stickerMatchesEmoji(["❤"], "❤️")).toBe(true);
        expect(stickerMatchesEmoji(["😺"], "🐶")).toBe(false);
    });
});

describe("stickerEmojiList", () => {
    it("keeps the emoji of a list of texts, without repeats, 20 at most", () => {
        const emoji = [..."😀😃😄😁😆😅😂🤣😊😇🙂🙃😉😌😍🥰😘😗😙😚😋"];

        expect(stickerEmojiList(["😺", "cat", "😺", 3, "👍🏽 ❤️"])).toEqual(["😺", "👍🏽", "❤️"]);
        expect(stickerEmojiList(emoji)).toEqual(emoji.slice(0, 20));
        expect(stickerEmojiList("😺")).toEqual([]);
        expect(stickerEmojiList(undefined)).toEqual([]);
    });

    it("keeps emoji written without their emoji presentation selector, as Telegram sends some, in the qualified form", () => {
        expect(stickerEmojiList(["✌", "👁", "❤"])).toEqual(["✌️", "👁️", "❤️"]);
        expect(stickerEmojiList(["✌️", "👁️"])).toEqual(["✌️", "👁️"]);
        expect(stickerEmojiList(["✌🏽"])).toEqual(["✌🏽"]);
        expect(stickerEmojiList(["👁‍🗨"])).toEqual(["👁️‍🗨️"]);
        expect(stickerEmojiList(["1⃣"])).toEqual(["1️⃣"]);
        expect(stickerEmojiList(["1", "#", "*"])).toEqual([]);
        expect(stickerEmojiList(["☺︎"])).toEqual([]);
    });
});

describe("withStickerEmoji", () => {
    it("writes the emoji to info and the first one as the body, keeping the rest of info", () => {
        expect(
            withStickerEmoji({ url: "mxc://example.org/cat", body: "cat", info: { w: 256, h: 256 } }, ["😺", "👋"]),
        ).toEqual({
            url: "mxc://example.org/cat",
            body: "😺",
            info: { "w": 256, "h": 256, "dev.hloth.telement.emoji": ["😺", "👋"] },
        });
    });

    it("drops what isn't emoji and repeats", () => {
        expect(withStickerEmoji({}, ["cat", "😺", "😺"])).toEqual({
            body: "😺",
            info: { "dev.hloth.telement.emoji": ["😺"] },
        });
    });

    it("removes the list and keeps the body when there are no emoji", () => {
        expect(withStickerEmoji({ body: "cat", info: { "w": 1, "dev.hloth.telement.emoji": ["😺"] } }, [])).toEqual({
            body: "cat",
            info: { w: 1 },
        });
    });
});
