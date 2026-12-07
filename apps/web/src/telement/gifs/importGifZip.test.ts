/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { type MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";
import { strToU8, zipSync, type Zippable } from "fflate";
import { mockPlatformPeg, unmockPlatformPeg } from "test-utils";

import type { GifFrame } from "../../BasePlatform";
import { showStickerToast } from "../stickers/stickerToast";
import { decodeMp4Frames } from "./decodeMp4Frames";
import { showProgressToast } from "./gifImportToast";
import { importGifZip } from "./importGifZip";
import { getSavedGifs, SAVED_GIFS_EVENT_TYPE } from "./savedGifs";

vi.mock("../stickers/stickerToast", () => ({ showStickerToast: vi.fn() }));
vi.mock("./decodeMp4Frames", () => ({ decodeMp4Frames: vi.fn() }));
vi.mock("./gifImportToast", () => ({ showProgressToast: vi.fn() }));

const MP4_A = new Uint8Array([0, 0, 0, 16, ...strToU8("ftypisom"), 1, 1, 1, 1]);
const MP4_B = new Uint8Array([0, 0, 0, 16, ...strToU8("ftypisom"), 2, 2, 2, 2]);
const GIF = strToU8("GIF89a a small one");

function gifZip(files: Record<string, Uint8Array>): Blob {
    const gifs = Object.keys(files).map((file) => ({ file, width: 480, height: 270, duration: 2 }));
    const manifest = { format: "telegram-stickers-zip", version: 2, source: "telegram", content: "gifs", gifs };
    const zippable: Zippable = { "manifest.json": strToU8(JSON.stringify(manifest)), ...files };
    return new Blob([zipSync(zippable, { level: 0 }) as Uint8Array<ArrayBuffer>]);
}

async function sha256(bytes: Uint8Array): Promise<string> {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>));
    return `sha256:${Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

async function* oneFrame(): AsyncGenerator<GifFrame> {
    yield { rgba: new Uint8Array(4), duration: 0.1 };
}

describe("importGifZip", () => {
    let accountData: Map<string, MatrixEvent>;
    let client: MatrixClient;
    let progress: { update: Mock<(text: string) => void>; close: Mock<() => void> };
    const makeGifFromFrames = vi.fn();
    const compressMedia = vi.fn();
    const canMakeGifs = vi.fn();

    const setList = (content: object): void => {
        accountData.set(SAVED_GIFS_EVENT_TYPE, new MatrixEvent({ type: SAVED_GIFS_EVENT_TYPE, content }));
    };
    const lastToast = (): string => vi.mocked(showStickerToast).mock.lastCall![0];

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
        progress = { update: vi.fn<(text: string) => void>(), close: vi.fn<() => void>() };
        vi.mocked(showProgressToast).mockReturnValue(progress);
        vi.mocked(decodeMp4Frames).mockImplementation(async () => ({ width: 48, height: 27, frames: oneFrame() }));
        canMakeGifs.mockResolvedValue(true);
        makeGifFromFrames.mockResolvedValue({
            data: new Uint8Array(100),
            mimetype: "image/gif",
            width: 48,
            height: 27,
        });
        compressMedia.mockResolvedValue({ data: new Uint8Array(1000), mimetype: "image/gif", width: 32, height: 18 });
        mockPlatformPeg({ canMakeGifs, makeGifFromFrames, compressMedia });
    });

    afterEach(() => {
        unmockPlatformPeg();
        vi.clearAllMocks();
    });

    it("needs the desktop app's media helper", async () => {
        canMakeGifs.mockResolvedValue(false);

        await importGifZip(client, gifZip({ "001.mp4": MP4_A }));

        expect(lastToast()).toBe("Importing GIFs needs the Telement desktop app.");
        expect(client.uploadContent).not.toHaveBeenCalled();
    });

    it("makes GIFs of the MP4s, keeps a GIF that doesn't get smaller, and adds them first in one write", async () => {
        setList({ gifs: [{ url: "mxc://example.org/old", body: "GIF", info: { mimetype: "image/gif", size: 9 } }] });

        await importGifZip(client, gifZip({ "001.mp4": MP4_A, "002.gif": GIF }));

        expect(makeGifFromFrames).toHaveBeenCalledWith(48, 27, expect.anything());
        expect(compressMedia).toHaveBeenCalledWith("gif", expect.any(Blob));
        expect(client.uploadContent).toHaveBeenCalledTimes(2);
        expect(client.setAccountData).toHaveBeenCalledTimes(1);
        const gifs = getSavedGifs(client);
        expect(gifs.map((gif) => [gif.url, gif.info.w, gif.info.size])).toEqual([
            ["mxc://example.org/up1", 48, 100],
            ["mxc://example.org/up2", 480, GIF.length],
            ["mxc://example.org/old", undefined, 9],
        ]);
        expect(gifs[0].source).toBe(await sha256(MP4_A));
        expect(progress.update.mock.calls.map(([text]) => text)).toEqual([
            "Importing GIFs… 1 of 2",
            "Importing GIFs… 2 of 2",
        ]);
        expect(progress.close).toHaveBeenCalled();
        expect(lastToast()).toBe("2 GIFs added to your GIFs.");
    });

    it("skips GIFs imported before and counts the ones that fail", async () => {
        setList({ gifs: [{ url: "mxc://example.org/a", body: "GIF", info: {}, source: await sha256(MP4_A) }] });
        makeGifFromFrames.mockResolvedValueOnce(null);

        await importGifZip(client, gifZip({ "001.mp4": MP4_A, "002.mp4": MP4_B, "003.gif": GIF }));

        expect(decodeMp4Frames).toHaveBeenCalledTimes(1);
        expect(lastToast()).toBe("1 GIF added to your GIFs. 1 couldn't be imported.");
    });

    it("says when every GIF was imported before, or none could be", async () => {
        setList({ gifs: [{ url: "mxc://example.org/a", body: "GIF", info: {}, source: await sha256(MP4_A) }] });
        await importGifZip(client, gifZip({ "001.mp4": MP4_A }));
        expect(lastToast()).toBe("These GIFs are already in your GIFs.");
        expect(client.setAccountData).not.toHaveBeenCalled();

        vi.mocked(decodeMp4Frames).mockRejectedValue(new Error("Can't decode"));
        await importGifZip(client, gifZip({ "001.mp4": MP4_B }));
        expect(lastToast()).toBe("None of these GIFs could be imported.");
    });

    it("says why a zip can't be imported", async () => {
        await importGifZip(client, gifZip({}));
        expect(lastToast()).toBe("None of the GIFs in this zip can be read.");

        await importGifZip(client, new Blob(["not a zip"]));
        expect(lastToast()).toBe("This zip of GIFs is damaged and can't be imported.");
    });
});
