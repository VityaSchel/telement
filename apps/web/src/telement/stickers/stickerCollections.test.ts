/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";

import {
    addFavoriteSticker,
    addRecentSticker,
    clearRecentStickers,
    removeRecentSticker,
    stickerEntryFromContent,
    FAVORITE_STICKERS_EVENT_TYPE,
    favoriteStickerOrigins,
    getFavoriteStickers,
    getRecentStickers,
    importFavoriteStickers,
    isFavoriteSticker,
    moveStickerSources,
    RECENT_STICKERS_EVENT_TYPE,
    removeFavoriteSticker,
    type StickerEntry,
    stickerEntry,
} from "./stickerCollections";
import { parseImagePackContent } from "./parseImagePack";
import { accountDataClient } from "../../test/telement/accountDataClient";

const entry = (name: string): StickerEntry => ({ url: `mxc://example.org/${name}`, body: name, info: {} });
const urls = (entries: StickerEntry[]): string[] =>
    entries.map((sticker) => sticker.url.slice("mxc://example.org/".length));

describe("recent and favorite stickers", () => {
    let accountData: Map<string, MatrixEvent>;
    let client: MatrixClient;
    let setList: (type: string, content: object) => void;

    beforeEach(() => {
        ({ client, accountData, setContent: setList } = accountDataClient());
    });

    describe("recents", () => {
        it("puts each sent sticker first, once", async () => {
            await addRecentSticker(client, entry("a"));
            await addRecentSticker(client, entry("b"));
            await addRecentSticker(client, entry("a"));

            expect(urls(getRecentStickers(client))).toEqual(["a", "b"]);
        });

        it("keeps the 20 newest", async () => {
            for (let i = 0; i < 25; i++) await addRecentSticker(client, entry(`s${i}`));

            const recents = getRecentStickers(client);
            expect(recents).toHaveLength(20);
            expect(urls(recents).slice(0, 2)).toEqual(["s24", "s23"]);
            expect(urls(recents).at(-1)).toBe("s5");
        });

        it("keeps the account data's other keys and skips entries it can't use", async () => {
            setList(RECENT_STICKERS_EVENT_TYPE, {
                "stickers": [
                    entry("a"),
                    { url: "https://example.org/b" },
                    "c",
                    { url: "mxc://example.org/d", info: 1 },
                ],
                "org.example.kept": true,
            });

            expect(getRecentStickers(client)).toEqual([entry("a"), { url: "mxc://example.org/d", body: "", info: {} }]);

            await addRecentSticker(client, entry("e"));
            expect(accountData.get(RECENT_STICKERS_EVENT_TYPE)?.getContent()).toEqual({
                "stickers": [entry("e"), entry("a"), { url: "mxc://example.org/d", body: "", info: {} }],
                "org.example.kept": true,
            });
        });

        it("removes one", async () => {
            await addRecentSticker(client, entry("a"));
            await addRecentSticker(client, entry("b"));

            await removeRecentSticker(client, "mxc://example.org/a");

            expect(getRecentStickers(client)).toEqual([entry("b")]);
        });

        it("clears them", async () => {
            await addRecentSticker(client, entry("a"));

            await clearRecentStickers(client);

            expect(getRecentStickers(client)).toEqual([]);
        });
    });

    describe("favorites", () => {
        it("adds a favorite first, once", async () => {
            await addFavoriteSticker(client, entry("a"));
            await addFavoriteSticker(client, entry("b"));
            vi.mocked(client.setAccountData).mockClear();

            await expect(addFavoriteSticker(client, entry("a"))).resolves.toBeUndefined();

            expect(client.setAccountData).not.toHaveBeenCalled();
            expect(urls(getFavoriteStickers(client))).toEqual(["b", "a"]);
            expect(isFavoriteSticker(client, entry("a").url)).toBe(true);
            expect(isFavoriteSticker(client, entry("c").url)).toBe(false);
        });

        it("keeps 20, the oldest making room for a new one", async () => {
            for (let i = 0; i < 20; i++) await addFavoriteSticker(client, entry(`f${i}`));

            await expect(addFavoriteSticker(client, entry("new"))).resolves.toEqual(entry("f0"));

            const favorites = getFavoriteStickers(client);
            expect(favorites).toHaveLength(20);
            expect(urls(favorites)[0]).toBe("new");
            expect(urls(favorites)).not.toContain("f0");
        });

        it("adds imported ones after the user's own, which keep their places, and tells them later", async () => {
            setList(FAVORITE_STICKERS_EVENT_TYPE, { stickers: [entry("a"), entry("b")] });

            const result = await importFavoriteStickers(client, [
                { ...entry("c"), origin: "telegram:3" },
                { ...entry("b"), origin: "telegram:2" },
                { ...entry("c"), origin: "telegram:3" },
            ]);

            expect(result).toEqual({ added: 1, leftOut: 0 });
            expect(urls(getFavoriteStickers(client))).toEqual(["a", "b", "c"]);
            expect(favoriteStickerOrigins(client)).toEqual(new Set(["telegram:2", "telegram:3"]));
        });

        it("leaves out imported ones past 20 rather than one of the user's own", async () => {
            const own = Array.from({ length: 19 }, (_, index) => entry(String(index)));
            setList(FAVORITE_STICKERS_EVENT_TYPE, { stickers: own });

            await expect(importFavoriteStickers(client, [entry("x"), entry("y"), entry("z")])).resolves.toEqual({
                added: 1,
                leftOut: 2,
            });
            expect(urls(getFavoriteStickers(client))).toEqual([...urls(own), "x"]);
        });

        it("removes a favorite", async () => {
            await addFavoriteSticker(client, entry("a"));
            await addFavoriteSticker(client, entry("b"));

            await removeFavoriteSticker(client, entry("a").url);

            expect(urls(getFavoriteStickers(client))).toEqual(["b"]);
            expect(accountData.has(FAVORITE_STICKERS_EVENT_TYPE)).toBe(true);
        });
    });

    describe("while writes wait for their sync", () => {
        /** Holds each write until it is let through, as the client resolves it only once it syncs back. */
        const holdWrites = (): (() => Promise<void>) => {
            const held: Array<() => void> = [];
            vi.mocked(client.setAccountData).mockImplementation(async (type, content) => {
                await new Promise<void>((resolve) => held.push(resolve));
                setList(type, content);
                return {};
            });
            let released = 0;
            return async () => {
                await vi.waitFor(() => expect(held.length).toBeGreaterThan(released));
                held[released++]();
            };
        };

        it("keeps every sticker sent in a row in Recent", async () => {
            const release = holdWrites();

            const sent = Promise.all([addRecentSticker(client, entry("a")), addRecentSticker(client, entry("b"))]);
            await release();
            await release();
            await sent;

            expect(urls(getRecentStickers(client))).toEqual(["b", "a"]);
        });

        it("adds a favorite asked for twice once, and keeps another added meanwhile", async () => {
            const release = holdWrites();

            const added = Promise.all([
                addFavoriteSticker(client, entry("a")),
                addFavoriteSticker(client, entry("a")),
                addFavoriteSticker(client, entry("b")),
            ]);
            for (let i = 0; i < 3; i++) await release();
            await added;

            expect(urls(getFavoriteStickers(client))).toEqual(["b", "a"]);
        });

        it("goes on with the next write when one fails", async () => {
            vi.mocked(client.setAccountData).mockRejectedValueOnce(new Error("offline"));

            await expect(addRecentSticker(client, entry("a"))).rejects.toThrow("offline");
            await addRecentSticker(client, entry("b"));

            expect(urls(getRecentStickers(client))).toEqual(["b"]);
        });
    });

    describe("moveStickerSources", () => {
        type PackPlace = { roomId: string; stateKey: string };
        const from: PackPlace = { roomId: "!old:example.org", stateKey: "pets" };
        const to: PackPlace = { roomId: "!new:example.org", stateKey: "pets-shared" };
        const other: PackPlace = { roomId: "!other:example.org", stateKey: "birds" };
        const fromPack = (name: string, pack: PackPlace): StickerEntry => ({
            ...entry(name),
            source: { room_id: pack.roomId, state_key: pack.stateKey, shortcode: name },
        });

        it("points the recent and favorite stickers from the pack at its new place, and leaves the others", async () => {
            setList(RECENT_STICKERS_EVENT_TYPE, { stickers: [fromPack("cat", from), fromPack("owl", other)] });
            setList(FAVORITE_STICKERS_EVENT_TYPE, { stickers: [fromPack("dog", from)] });

            await moveStickerSources(client, from, to);

            expect(getRecentStickers(client)).toEqual([fromPack("cat", to), fromPack("owl", other)]);
            expect(getFavoriteStickers(client)).toEqual([fromPack("dog", to)]);
        });

        it("writes nothing when no sticker is from the pack", async () => {
            setList(RECENT_STICKERS_EVENT_TYPE, { stickers: [entry("a")] });
            setList(FAVORITE_STICKERS_EVENT_TYPE, { stickers: [fromPack("owl", other)] });

            await moveStickerSources(client, from, to);

            expect(client.setAccountData).not.toHaveBeenCalled();
        });
    });
});

describe("stickerEntry", () => {
    const pack = parseImagePackContent({
        images: {
            cat: { url: "mxc://example.org/cat", body: "😺", info: { w: 256 } },
            dog: { url: "mxc://example.org/dog" },
        },
    })!;

    it("keeps the whole image and where it came from", () => {
        expect(stickerEntry(pack.images[0], { roomId: "!packs:example.org", stateKey: "pets" })).toEqual({
            url: "mxc://example.org/cat",
            body: "😺",
            info: { w: 256 },
            source: { room_id: "!packs:example.org", state_key: "pets", shortcode: "cat" },
        });
    });

    it("falls back to the shortcode as its text, and has no source outside a room", () => {
        expect(stickerEntry(pack.images[1], { roomId: undefined, stateKey: undefined })).toEqual({
            url: "mxc://example.org/dog",
            body: "dog",
            info: {},
        });
    });
});

describe("stickerEntryFromContent", () => {
    it("keeps a sent sticker's image, text and info, and nothing that isn't a sticker", () => {
        expect(
            stickerEntryFromContent({ url: "mxc://example.org/cat", body: "😺", info: { w: 256 }, msgtype: "x" }),
        ).toEqual({ url: "mxc://example.org/cat", body: "😺", info: { w: 256 } });
        expect(stickerEntryFromContent({ body: "😺" })).toBeNull();
    });
});
