/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventType, type MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";

import { showShortToast } from "../toast/showShortToast";
import { accountDataClient } from "../../test/telement/accountDataClient";
import { MAX_SAVED_GIFS, SAVED_GIFS_EVENT_TYPE } from "./savedGifs";
import { toggleSavedGif } from "./toggleSavedGif";

vi.mock("../toast/showShortToast", () => ({ showShortToast: vi.fn() }));

const INFO = { mimetype: "image/gif", size: 900, w: 480, h: 270 };
const gifMessage = new MatrixEvent({
    type: EventType.RoomMessage,
    content: { msgtype: "m.image", body: "GIF", url: "mxc://example.org/gif", info: INFO },
});

describe("toggleSavedGif", () => {
    let accountData: Map<string, MatrixEvent>;
    let client: MatrixClient;
    let setContent: (type: string, content: object) => void;

    beforeEach(() => {
        vi.mocked(showShortToast).mockClear();
        ({ client, accountData, setContent } = accountDataClient());
    });

    it("saves a GIF from a chat, then removes it, saying so each time", async () => {
        await toggleSavedGif(client, gifMessage);
        expect(accountData.get(SAVED_GIFS_EVENT_TYPE)?.getContent().gifs).toEqual([
            { url: "mxc://example.org/gif", body: "GIF", info: INFO },
        ]);
        expect(showShortToast).toHaveBeenLastCalledWith("GIF saved");

        await toggleSavedGif(client, gifMessage);
        expect(accountData.get(SAVED_GIFS_EVENT_TYPE)?.getContent().gifs).toEqual([]);
        expect(showShortToast).toHaveBeenLastCalledWith("GIF removed");
    });

    it("says when the oldest GIF made room", async () => {
        setContent(SAVED_GIFS_EVENT_TYPE, {
            gifs: Array.from({ length: MAX_SAVED_GIFS }, (_, index) => ({
                url: `mxc://example.org/${index}`,
                body: "GIF",
                info: { ...INFO, size: index },
            })),
        });

        await toggleSavedGif(client, gifMessage);

        expect(showShortToast).toHaveBeenLastCalledWith("GIF saved in place of the oldest one");
    });

    it("says when the GIF couldn't be saved", async () => {
        vi.mocked(client.setAccountData).mockRejectedValueOnce(new Error("Network error"));

        await toggleSavedGif(client, gifMessage);

        expect(showShortToast).toHaveBeenLastCalledWith("Couldn't save the GIF");
    });
});
