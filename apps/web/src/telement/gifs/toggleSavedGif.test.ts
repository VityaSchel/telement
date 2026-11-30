/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventType, type MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";

import { showStickerToast } from "../stickers/stickerToast";
import { MAX_SAVED_GIFS, SAVED_GIFS_EVENT_TYPE, type SavedGif } from "./savedGifs";
import { toggleSavedGif } from "./toggleSavedGif";

vi.mock("../stickers/stickerToast", () => ({ showStickerToast: vi.fn() }));

const INFO = { mimetype: "image/gif", size: 900, w: 480, h: 270 };
const gifMessage = new MatrixEvent({
    type: EventType.RoomMessage,
    content: { msgtype: "m.image", body: "GIF", url: "mxc://example.org/gif", info: INFO },
});

describe("toggleSavedGif", () => {
    let accountData: Map<string, MatrixEvent>;
    let client: MatrixClient;

    const setList = (gifs: SavedGif[]): void => {
        accountData.set(SAVED_GIFS_EVENT_TYPE, new MatrixEvent({ type: SAVED_GIFS_EVENT_TYPE, content: { gifs } }));
    };

    beforeEach(() => {
        vi.mocked(showStickerToast).mockClear();
        accountData = new Map();
        client = {
            getAccountData: (type: string) => accountData.get(type),
            setAccountData: vi.fn(async (_type: string, content: { gifs: SavedGif[] }) => {
                setList(content.gifs);
                return {};
            }),
        } as unknown as MatrixClient;
    });

    it("saves a GIF from a chat, then removes it, saying so each time", async () => {
        await toggleSavedGif(client, gifMessage);
        expect(accountData.get(SAVED_GIFS_EVENT_TYPE)?.getContent().gifs).toEqual([
            { url: "mxc://example.org/gif", body: "GIF", info: INFO },
        ]);
        expect(showStickerToast).toHaveBeenLastCalledWith("GIF saved");

        await toggleSavedGif(client, gifMessage);
        expect(accountData.get(SAVED_GIFS_EVENT_TYPE)?.getContent().gifs).toEqual([]);
        expect(showStickerToast).toHaveBeenLastCalledWith("GIF removed");
    });

    it("says when the oldest GIF made room", async () => {
        setList(
            Array.from({ length: MAX_SAVED_GIFS }, (_, index) => ({
                url: `mxc://example.org/${index}`,
                body: "GIF",
                info: { ...INFO, size: index },
            })),
        );

        await toggleSavedGif(client, gifMessage);

        expect(showStickerToast).toHaveBeenLastCalledWith("GIF saved in place of the oldest one");
    });

    it("says when the GIF couldn't be saved", async () => {
        vi.mocked(client.setAccountData).mockRejectedValueOnce(new Error("Network error"));

        await toggleSavedGif(client, gifMessage);

        expect(showStickerToast).toHaveBeenLastCalledWith("Couldn't save the GIF");
    });
});
