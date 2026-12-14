/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";
import { mockPlatformPeg, unmockPlatformPeg } from "test-utils";

import type { GifFrame } from "../../BasePlatform";
import { accountDataClient } from "../../test/telement/accountDataClient";
import { decodeMp4Frames } from "./decodeMp4Frames";
import { importTelegramGifs, type TelegramGif } from "./importGifs";
import { getSavedGifs, SAVED_GIFS_EVENT_TYPE } from "./savedGifs";
import { telegramImportKey } from "../telegram-import/TelegramImportState";

vi.mock("./decodeMp4Frames", () => ({ decodeMp4Frames: vi.fn() }));

const MP4 = new Blob([new Uint8Array(64)], { type: "video/mp4" });
const SMALL_GIF = new Blob(["GIF89a a small one"], { type: "image/gif" });

async function* oneFrame(): AsyncGenerator<GifFrame> {
    yield { rgba: new Uint8Array(4), duration: 0.1 };
}

describe("importTelegramGifs", () => {
    let client: MatrixClient;
    let setContent: (type: string, content: object) => void;
    const makeGifFromFrames = vi.fn();
    const compressMedia = vi.fn();

    const files: Record<string, Blob> = { "1": MP4, "2": SMALL_GIF, "3": MP4 };
    const take = vi.fn(async (id: string) => files[id] ?? null);

    beforeEach(() => {
        let uploads = 0;
        ({ client, setContent } = accountDataClient());
        client.uploadContent = vi.fn(async () => ({ content_uri: `mxc://example.org/up${++uploads}` }));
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
        setContent(SAVED_GIFS_EVENT_TYPE, {
            gifs: [{ url: "mxc://example.org/old", body: "GIF", info: { mimetype: "image/gif", size: 9 } }],
        });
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

    it("keeps the GIF the media helper re-encodes when it is smaller, at the helper's size", async () => {
        compressMedia.mockResolvedValueOnce({ data: new Uint8Array(4), mimetype: "image/gif", width: 32, height: 18 });

        const result = await importTelegramGifs(
            client,
            [{ id: "2", mimetype: "image/gif", width: 480, height: 270 }],
            take,
        );

        expect(result).toEqual({ added: 1, failed: 0, repeated: 0 });
        const [blob, options] = vi.mocked(client.uploadContent).mock.calls[0];
        expect((blob as Blob).size).toBe(4);
        expect(options).toEqual({ type: "image/gif", includeFilename: false });
        expect(getSavedGifs(client)[0].info).toEqual({ mimetype: "image/gif", w: 32, h: 18, size: 4 });
    });

    it("counts a GIF the media helper can't shrink, whose size Telegram doesn't give, as failed", async () => {
        const result = await importTelegramGifs(client, [{ id: "2", mimetype: "image/gif" }], take);

        expect(result).toEqual({ added: 0, failed: 1, repeated: 0 });
        expect(client.uploadContent).not.toHaveBeenCalled();
    });

    it("skips GIFs imported before without taking their files, and counts the ones that fail", async () => {
        setContent(SAVED_GIFS_EVENT_TYPE, {
            gifs: [{ url: "mxc://example.org/a", body: "GIF", info: {}, source: telegramImportKey("1") }],
        });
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
