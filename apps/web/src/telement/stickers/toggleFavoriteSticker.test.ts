/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { beforeEach, describe, expect, it, vi } from "vitest";
import { type MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";

import { FAVORITE_STICKERS_EVENT_TYPE, MAX_FAVORITE_STICKERS, type StickerEntry } from "./stickerCollections";
import { showShortToast } from "../toast/showShortToast";
import { toggleFavoriteSticker } from "./toggleFavoriteSticker";

vi.mock("../toast/showShortToast", () => ({ showShortToast: vi.fn() }));

const entry = (name: string): StickerEntry => ({ url: `mxc://example.org/${name}`, body: name, info: {} });

describe("toggleFavoriteSticker", () => {
    let accountData: Map<string, MatrixEvent>;
    let client: MatrixClient;

    const setFavorites = (stickers: StickerEntry[]): void => {
        accountData.set(
            FAVORITE_STICKERS_EVENT_TYPE,
            new MatrixEvent({ type: FAVORITE_STICKERS_EVENT_TYPE, content: { stickers } }),
        );
    };
    const favorites = (): StickerEntry[] => accountData.get(FAVORITE_STICKERS_EVENT_TYPE)?.getContent().stickers;

    beforeEach(() => {
        vi.mocked(showShortToast).mockClear();
        accountData = new Map();
        client = {
            getAccountData: (type: string) => accountData.get(type),
            setAccountData: vi.fn(async (type: string, content: object) => {
                accountData.set(type, new MatrixEvent({ type, content }));
                return {};
            }),
        } as unknown as MatrixClient;
    });

    it("adds a sticker to the favorites, then removes it, saying so each time", async () => {
        await toggleFavoriteSticker(client, entry("cat"));
        expect(favorites()).toEqual([entry("cat")]);
        expect(showShortToast).toHaveBeenLastCalledWith("Sticker added to favorites");

        await toggleFavoriteSticker(client, entry("cat"));
        expect(favorites()).toEqual([]);
        expect(showShortToast).toHaveBeenLastCalledWith("Sticker removed from favorites");
    });

    it("says when the oldest favorite made room", async () => {
        setFavorites(Array.from({ length: MAX_FAVORITE_STICKERS }, (_, index) => entry(String(index))));

        await toggleFavoriteSticker(client, entry("cat"));

        expect(favorites()[0]).toEqual(entry("cat"));
        expect(showShortToast).toHaveBeenLastCalledWith("Sticker added to favorites in place of the oldest one");
    });

    it("says when the favorites couldn't be changed", async () => {
        vi.mocked(client.setAccountData).mockRejectedValueOnce(new Error("Network error"));

        await toggleFavoriteSticker(client, entry("cat"));

        expect(showShortToast).toHaveBeenLastCalledWith("Couldn't change your favorite stickers");
    });
});
