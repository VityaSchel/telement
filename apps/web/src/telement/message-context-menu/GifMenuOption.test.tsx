/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import { EventType, MatrixEvent } from "matrix-js-sdk/src/matrix";

import { SAVED_GIFS_EVENT_TYPE } from "../gifs/savedGifs";
import { toggleSavedGif } from "../gifs/toggleSavedGif";
import {
    setAccountData,
    setUpStickerTestClient,
    type StickerTestClient,
} from "../stickers/__mocks__/stickerTestClient";
import { GifMenuOption } from "./GifMenuOption";

vi.mock("../gifs/toggleSavedGif", () => ({ toggleSavedGif: vi.fn(() => Promise.resolve()) }));

const INFO = { "mimetype": "image/gif", "size": 900, "w": 480, "h": 270, "org.matrix.msc4230.is_animated": true };

describe("GifMenuOption", () => {
    let test: StickerTestClient;
    const onFinished = vi.fn();

    beforeEach(() => {
        test = setUpStickerTestClient();
        onFinished.mockReset();
        vi.mocked(toggleSavedGif).mockClear();
    });

    it("saves the GIF, closing the menu", async () => {
        const event = new MatrixEvent({
            type: EventType.RoomMessage,
            content: { msgtype: "m.image", body: "GIF", url: "mxc://example.org/gif", info: INFO },
        });
        render(<GifMenuOption client={test.client} mxEvent={event} onFinished={onFinished} />);

        await userEvent.click(screen.getByRole("menuitem", { name: "Save GIF" }));

        expect(onFinished).toHaveBeenCalled();
        expect(toggleSavedGif).toHaveBeenCalledWith(test.client, event);
    });

    it("offers to remove an encrypted GIF whose copy the user saved", () => {
        setAccountData(test, SAVED_GIFS_EVENT_TYPE, {
            gifs: [{ url: "mxc://example.org/copy", body: "GIF", info: INFO }],
        });
        const event = new MatrixEvent({
            type: EventType.RoomMessage,
            content: { msgtype: "m.image", body: "GIF", file: { url: "mxc://example.org/ciphertext" }, info: INFO },
        });

        render(<GifMenuOption client={test.client} mxEvent={event} onFinished={onFinished} />);

        expect(screen.getByRole("menuitem", { name: "Remove from GIFs" })).toBeInTheDocument();
    });
});
