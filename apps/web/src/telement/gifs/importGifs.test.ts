/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";
import { mockPlatformPeg, unmockPlatformPeg } from "test-utils";

import type { GifFrame } from "../../BasePlatform";
import { decodeMp4Frames } from "./decodeMp4Frames";
import { gifImportResultText, importTelegramGifs, telegramGifSource, type TelegramGif } from "./importGifs";
import { getSavedGifs, SAVED_GIFS_EVENT_TYPE } from "./savedGifs";

vi.mock("./decodeMp4Frames", () => ({ decodeMp4Frames: vi.fn() }));

const MP4 = new Blob([new Uint8Array(64)], { type: "video/mp4" });
const SMALL_GIF = new Blob(["GIF89a a small one"], { type: "image/gif" });

async function* oneFrame(): AsyncGenerator<GifFrame> {
    yield { rgba: new Uint8Array(4), duration: 0.1 };
}

describe("importTelegramGifs", () => {
    let accountData: Map<string, MatrixEvent>;
    let client: MatrixClient;
    const makeGifFromFrames = vi.fn();
    const compressMedia = vi.fn();

    const setList = (content: object): void => {
        accountData.set(SAVED_GIFS_EVENT_TYPE, new MatrixEvent({ type: SAVED_GIFS_EVENT_TYPE, content }));
    };
    const files: Record<string, Blob> = { "1": MP4, "2": SMALL_GIF, "3": MP4 };
    const take = vi.fn(async (id: string) => files[id] ?? null);

    beforeEach(() => {
        accountData = new Map();
        let uploads = 0;
        client = {
            getAccountData: (type: string) => accountData.get(type),
            setAccountData: vi.fn(async (_type: string, content: object) => {
                setList(content);
                return {};
            }),
            uploadContent: vi.fn(async () => ({ content_uri: `mxc://example.org/up${++uploads}` })),
        } as unknown as MatrixClient;
        vi.mocked(decodeMp4Frames).mockImplementation(async () => ({ width: 48, height: 27, frames: oneFrame() }));
        makeGifFromFrames.mockResolvedValue({
            data: new Uint8Array(100),
            mimetype: "image/gif",
            width: 48,
            height: 27,
        });
        compressMedia.mockResolvedValue({ data: new Uint8Array(1000), mimetype: "image/gif", width: 32, height: 18 });
        mockPlatformPeg({ makeGifFromFrames, compressMedia });
    });

    afterEach(() => {
        unmockPlatformPeg();
        vi.clearAllMocks();
    });

    const mp4 = (id: string): TelegramGif => ({ id, mimetype: "video/mp4", width: 480, height: 270 });

    it("makes GIFs of the MP4s, keeps a GIF that doesn't get smaller, and adds them first in one write", async () => {
        setList({ gifs: [{ url: "mxc://example.org/old", body: "GIF", info: { mimetype: "image/gif", size: 9 } }] });
        const progress = vi.fn();

        const result = await importTelegramGifs(
            client,
            [mp4("1"), { id: "2", mimetype: "image/gif", width: 480, height: 270 }],
            take,
            progress,
        );

        expect(result).toEqual({ added: 2, failed: 0, repeated: 0 });
        expect(makeGifFromFrames).toHaveBeenCalledWith(48, 27, expect.anything());
        expect(compressMedia).toHaveBeenCalledWith("gif", SMALL_GIF);
        expect(client.setAccountData).toHaveBeenCalledTimes(1);
        const gifs = getSavedGifs(client);
        expect(gifs.map((gif) => [gif.url, gif.info.w, gif.info.size, gif.source])).toEqual([
            ["mxc://example.org/up1", 48, 100, "telegram:1"],
            ["mxc://example.org/up2", 480, SMALL_GIF.size, "telegram:2"],
            ["mxc://example.org/old", undefined, 9, undefined],
        ]);
        expect(progress.mock.calls).toEqual([
            [1, 2],
            [2, 2],
        ]);
    });

    it("skips GIFs imported before without taking their files, and counts the ones that fail", async () => {
        setList({ gifs: [{ url: "mxc://example.org/a", body: "GIF", info: {}, source: telegramGifSource("1") }] });
        makeGifFromFrames.mockResolvedValueOnce(null);

        const result = await importTelegramGifs(client, [mp4("1"), mp4("3"), mp4("missing")], take);

        expect(take).not.toHaveBeenCalledWith("1");
        expect(result).toEqual({ added: 0, failed: 2, repeated: 1 });
        expect(client.setAccountData).not.toHaveBeenCalled();
    });

    it("counts a GIF whose MP4 can't be decoded as failed", async () => {
        vi.mocked(decodeMp4Frames).mockRejectedValue(new Error("Can't decode"));
        expect(await importTelegramGifs(client, [mp4("1")], take)).toEqual({ added: 0, failed: 1, repeated: 0 });
    });
});

describe("gifImportResultText", () => {
    it("says how many were added, failed, or were there already", () => {
        expect(gifImportResultText({ added: 2, failed: 0, repeated: 0 })).toBe("2 GIFs added to your GIFs.");
        expect(gifImportResultText({ added: 1, failed: 1, repeated: 3 })).toBe(
            "1 GIF added to your GIFs. 1 couldn't be imported.",
        );
        expect(gifImportResultText({ added: 0, failed: 0, repeated: 4 })).toBe("These GIFs are already in your GIFs.");
        expect(gifImportResultText({ added: 0, failed: 2, repeated: 0 })).toBe("None of these GIFs could be imported.");
    });
});
