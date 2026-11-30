/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import { EventType } from "matrix-js-sdk/src/matrix";
import { mkEvent } from "test-utils";

import { FAVORITE_STICKERS_EVENT_TYPE } from "../stickers/stickerCollections";
import { toggleFavoriteSticker } from "../stickers/toggleFavoriteSticker";
import { openStickerSheetForEvent } from "../stickers/StickerPackSheet";
import {
    setAccountData,
    setUpStickerTestClient,
    type StickerTestClient,
} from "../stickers/__mocks__/stickerTestClient";
import { StickerMenuOptions } from "./StickerMenuOptions";

vi.mock("../stickers/StickerPackSheet", () => ({ openStickerSheetForEvent: vi.fn() }));
vi.mock("../stickers/toggleFavoriteSticker", () => ({ toggleFavoriteSticker: vi.fn(() => Promise.resolve()) }));

const fox = { url: "mxc://example.org/fox", body: "🦊", info: { w: 256, h: 256 } };

describe("StickerMenuOptions", () => {
    let test: StickerTestClient;
    const onFinished = vi.fn();
    const event = mkEvent({
        event: true,
        type: EventType.Sticker,
        room: "!room:example.org",
        user: "@mira:example.org",
        content: fox,
    });

    beforeEach(() => {
        test = setUpStickerTestClient();
    });

    afterEach(() => {
        vi.mocked(openStickerSheetForEvent).mockClear();
        vi.mocked(toggleFavoriteSticker).mockClear();
        onFinished.mockReset();
    });

    it("opens the sticker's pack, closing the menu", async () => {
        render(<StickerMenuOptions client={test.client} mxEvent={event} onFinished={onFinished} />);

        await userEvent.click(screen.getByRole("menuitem", { name: "View pack" }));

        expect(onFinished).toHaveBeenCalled();
        expect(openStickerSheetForEvent).toHaveBeenCalledWith(test.client, event);
    });

    it("adds the sticker to the favorites, or removes it once it is one", async () => {
        const { unmount } = render(<StickerMenuOptions client={test.client} mxEvent={event} onFinished={onFinished} />);
        await userEvent.click(screen.getByRole("menuitem", { name: "Add to favorites" }));
        expect(toggleFavoriteSticker).toHaveBeenCalledWith(test.client, fox);
        unmount();

        setAccountData(test, FAVORITE_STICKERS_EVENT_TYPE, { stickers: [fox] });
        render(<StickerMenuOptions client={test.client} mxEvent={event} onFinished={onFinished} />);
        expect(screen.getByRole("menuitem", { name: "Remove from favorites" })).toBeInTheDocument();
    });

    it("offers nothing for a sticker without an image", () => {
        const broken = mkEvent({
            event: true,
            type: EventType.Sticker,
            room: "!room:example.org",
            user: "@mira:example.org",
            content: { body: "🦊" },
        });

        const { container } = render(
            <StickerMenuOptions client={test.client} mxEvent={broken} onFinished={onFinished} />,
        );

        expect(container).toBeEmptyDOMElement();
    });
});
