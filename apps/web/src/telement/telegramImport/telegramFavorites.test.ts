/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";

import { newPackContent } from "../stickers/ImagePackWriter";
import { findImportedPacks, uploadImportedSticker } from "../stickers/importStickerPack";
import { parseImagePackContent } from "../stickers/parseImagePack";
import { FAVORITE_STICKERS_EVENT_TYPE, getFavoriteStickers, type StickerEntry } from "../stickers/stickerCollections";
import { importTelegramFavorites, newTelegramFavorites, planTelegramFavorites } from "./telegramFavorites";
import type { TelegramFileEntry, TelegramLibrary, TelegramSetEntry } from "./TelegramImportState";

vi.mock("../stickers/importStickerPack", () => ({ findImportedPacks: vi.fn(), uploadImportedSticker: vi.fn() }));
vi.mock("../stickers/prepareStickerImage", async (original) => ({
    ...(await original<typeof import("../stickers/prepareStickerImage")>()),
    sniffStickerType: async (blob: Blob) => ((await blob.text()) === "damaged" ? undefined : "image/webp"),
}));

const sticker = (id: string, emoji: string[]): TelegramFileEntry => ({
    id,
    mimetype: "image/webp",
    size: 10,
    emoji,
    hasThumb: true,
});
const CAT = sticker("101", ["🐱"]);
const DOG = sticker("102", ["🐶"]);
const SINGLE = sticker("501", ["🐟", "🐠"]);
const ANIMALS: TelegramSetEntry = {
    id: "100",
    title: "Animals",
    shortName: "Animals",
    count: 2,
    masks: false,
    stickers: [CAT, DOG],
};

function library(favorites: TelegramFileEntry[]): TelegramLibrary {
    return { gifs: [], favorites, stickerSets: [ANIMALS], emojiSets: [], complete: true };
}

describe("importing favorite stickers from Telegram", () => {
    let client: MatrixClient;
    let accountData: Map<string, MatrixEvent>;
    const take = vi.fn(async (id: string) => new Blob([id]));

    /** The user's own pack imported from the set before, its stickers with these emoji. */
    function mockImportedPack(emoji: string[][]): void {
        const content = newPackContent({
            name: "Animals",
            stickers: emoji.map((list, index) => ({ url: `mxc://example.org/old${index}`, info: {}, emoji: list })),
        });
        const pack = { roomId: "!packs", stateKey: "animals", stickers: parseImagePackContent(content)!.images };
        vi.mocked(findImportedPacks).mockReturnValue([{ packs: [pack] }] as unknown as ReturnType<
            typeof findImportedPacks
        >);
    }

    beforeEach(() => {
        accountData = new Map();
        client = {
            getAccountData: (type: string) => accountData.get(type),
            setAccountData: vi.fn(async (type: string, content: object) => {
                accountData.set(type, new MatrixEvent({ type, content }));
                return {};
            }),
        } as unknown as MatrixClient;
        vi.mocked(findImportedPacks).mockReturnValue([]);
        vi.mocked(uploadImportedSticker).mockImplementation(async (_client, file) => ({
            url: `mxc://example.org/${await file.text()}`,
            info: { w: 512, h: 512 },
        }));
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    it("uploads only a favorite of no imported set, and keeps Telegram's order", async () => {
        const plan = planTelegramFavorites(client, library([SINGLE, DOG]), [ANIMALS]);
        expect(plan.single).toEqual([SINGLE]);
        const saved = new Map<string, StickerEntry>([
            [
                DOG.id,
                {
                    url: "mxc://example.org/dog",
                    body: "🐶",
                    info: {},
                    source: { room_id: "!packs", state_key: "animals", shortcode: "dog" },
                },
            ],
        ]);
        const onSingle = vi.fn();

        const result = await importTelegramFavorites(client, plan, saved, take, onSingle);

        expect(result).toEqual({ added: 2, failed: 0, leftOut: 0 });
        expect(take.mock.calls).toEqual([["501"]]);
        expect(onSingle).toHaveBeenCalledOnce();
        expect(getFavoriteStickers(client)).toEqual([
            {
                url: "mxc://example.org/501",
                body: "🐟",
                info: expect.objectContaining({ w: 512, h: 512 }),
                origin: "telegram:501",
            },
            { ...saved.get(DOG.id), origin: "telegram:102" },
        ]);
    });

    it("finds the sticker of a set imported before, without downloading it", async () => {
        mockImportedPack([["🐱"], ["🐶"]]);
        const plan = planTelegramFavorites(client, library([DOG]), []);

        expect(plan.single).toEqual([]);
        await importTelegramFavorites(client, plan, new Map(), take);

        expect(uploadImportedSticker).not.toHaveBeenCalled();
        expect(getFavoriteStickers(client)[0]).toMatchObject({
            url: "mxc://example.org/old1",
            source: { room_id: "!packs", state_key: "animals", shortcode: "dog" },
        });
    });

    it.each([
        ["a sticker was removed from the pack", [["🐱"]]],
        ["the stickers were reordered", [["🐶"], ["🐱"]]],
        ["an emoji was changed", [["🐱"], ["🐶", "🐺"]]],
    ])("uploads it on its own rather than guess once %s", (_change, emoji) => {
        mockImportedPack(emoji);
        expect(planTelegramFavorites(client, library([DOG]), []).single).toEqual([DOG]);
    });

    it("skips those imported before", async () => {
        await importTelegramFavorites(client, planTelegramFavorites(client, library([CAT]), []), new Map(), take);

        expect(newTelegramFavorites(client, library([CAT]))).toEqual([]);
        expect(newTelegramFavorites(client, library([SINGLE, CAT]))).toEqual([SINGLE]);
    });

    it("counts those that can't be read or uploaded, and adds the rest", async () => {
        take.mockImplementation(async (id) => new Blob([id === CAT.id ? "damaged" : id]));
        vi.mocked(uploadImportedSticker).mockImplementationOnce(async () => {
            throw new Error("offline");
        });
        const plan = planTelegramFavorites(client, library([CAT, DOG, SINGLE]), []);

        await expect(importTelegramFavorites(client, plan, new Map(), take)).resolves.toEqual({
            added: 1,
            failed: 2,
            leftOut: 0,
        });
        expect(getFavoriteStickers(client).map(({ origin }) => origin)).toEqual(["telegram:501"]);
    });

    it("counts all as failed when the favorites can't be saved", async () => {
        vi.mocked(client.setAccountData).mockRejectedValue(new Error("offline"));
        const plan = planTelegramFavorites(client, library([CAT]), []);

        await expect(importTelegramFavorites(client, plan, new Map(), take)).resolves.toEqual({
            added: 0,
            failed: 1,
            leftOut: 0,
        });
        expect(accountData.has(FAVORITE_STICKERS_EVENT_TYPE)).toBe(false);
    });
});
