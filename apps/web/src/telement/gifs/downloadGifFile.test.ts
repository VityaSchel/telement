/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { downloadGifFile, GifDownloadError } from "./downloadGifFile";
import type { GiphyGif, GiphyImage, GiphyRenditionName } from "./parseGiphyResponse";

const MB = 1024 * 1024;

const url = (file: string): string => `https://media2.giphy.com/media/abc/${file}?cid=1&ep=v1_gifs_trending&ct=g`;
const ORIGINAL = url("giphy.gif");
const MEDIUM = url("giphy-downsized-medium.gif");
const SMALL = url("giphy-downsized.gif");

function makeGif(
    sizes: Partial<Record<GiphyRenditionName, number | undefined>>,
    urls: Record<string, string> = {},
): GiphyGif {
    const files: Partial<Record<GiphyRenditionName, string>> = {
        original: ORIGINAL,
        downsized_medium: MEDIUM,
        downsized: SMALL,
        fixed_height: url("200.gif"),
        ...urls,
    };
    const images = Object.fromEntries(
        Object.entries(sizes).map(([name, size]) => [
            name,
            { url: files[name as GiphyRenditionName]!, width: 480, height: 270, ...(size !== undefined && { size }) },
        ]),
    ) as Partial<Record<GiphyRenditionName, GiphyImage>>;
    const preview = images.fixed_height ?? images.original!;
    return { id: "abc", title: "Happy Dance GIF", images, preview };
}

function gifResponse(bytes: number, headers: Record<string, string> = {}): Response {
    return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/gif", ...headers } });
}

describe("downloadGifFile", () => {
    const fetchMock = vi.fn<typeof fetch>();

    beforeEach(() => {
        vi.stubGlobal("fetch", fetchMock);
        fetchMock.mockImplementation(async () => gifResponse(1000));
    });

    afterEach(() => {
        fetchMock.mockReset();
        vi.unstubAllGlobals();
    });

    it("downloads the original GIF, at the URL GIPHY gave, without cookies or a referrer, as a file named GIF", async () => {
        const file = await downloadGifFile(makeGif({ original: 1000, downsized: 1000 }));

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock).toHaveBeenCalledWith(ORIGINAL, {
            credentials: "omit",
            referrerPolicy: "no-referrer",
            signal: undefined,
        });
        expect(file).toBeInstanceOf(File);
        expect(file.name).toBe("GIF");
        expect(file.type).toBe("image/gif");
        expect(file.size).toBe(1000);
    });

    it("takes the copy downsized to 5 MB, then the one downsized to 2 MB, for an original over 5 MB", async () => {
        await downloadGifFile(makeGif({ original: 6 * MB, downsized_medium: 4 * MB, downsized: MB }));
        expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([MEDIUM]);

        fetchMock.mockClear();
        await downloadGifFile(makeGif({ original: 6 * MB, downsized: MB }));
        expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([SMALL]);
    });

    it("takes a copy that the server accepts", async () => {
        await downloadGifFile(makeGif({ original: 3000, downsized_medium: 2000, downsized: 1000 }), {
            uploadLimit: 1500,
        });
        expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([SMALL]);
    });

    it("takes the next copy when a file is larger than GIPHY said, reading no more of it than its headers", async () => {
        const original = gifResponse(3000, { "Content-Length": "3000" });
        const cancel = vi.spyOn(original.body!, "cancel");
        fetchMock
            .mockResolvedValueOnce(original)
            .mockResolvedValueOnce(gifResponse(2000))
            .mockResolvedValueOnce(gifResponse(1000));

        const file = await downloadGifFile(makeGif({ original: 1000, downsized_medium: 1000, downsized: 1000 }), {
            uploadLimit: 1500,
        });
        expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([ORIGINAL, MEDIUM, SMALL]);
        expect(cancel).toHaveBeenCalled();
        expect(file.size).toBe(1000);
    });

    it("downloads a file once, when a downsized copy is the original itself", async () => {
        fetchMock.mockImplementation(async () => gifResponse(2000));
        const gif = makeGif(
            { original: 1000, downsized_medium: 1000, downsized: 1000 },
            { downsized_medium: ORIGINAL },
        );

        await expect(downloadGifFile(gif, { uploadLimit: 1500 })).rejects.toMatchObject({ reason: "tooLarge" });
        expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([ORIGINAL, SMALL]);
    });

    it("fails when no copy is small enough, without downloading the ones GIPHY says are too large", async () => {
        const error = downloadGifFile(makeGif({ original: 6 * MB, downsized_medium: 5.5 * MB, downsized: 2 * MB }), {
            uploadLimit: MB,
        });
        await expect(error).rejects.toBeInstanceOf(GifDownloadError);
        await expect(error).rejects.toMatchObject({ reason: "tooLarge" });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("fails without a copy to send", async () => {
        await expect(downloadGifFile(makeGif({ fixed_height: 1000 }))).rejects.toMatchObject({ reason: "failed" });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
        [
            "GIPHY's web page for the GIF",
            () => new Response("<html></html>", { headers: { "Content-Type": "text/html" } }),
        ],
        ["a file of another type", () => new Response("RIFF", { headers: { "Content-Type": "image/webp" } })],
        ["an error", () => new Response("Not found", { status: 404, headers: { "Content-Type": "image/gif" } })],
        ["an empty file", () => gifResponse(0)],
    ])("fails on %s, without trying smaller copies", async (_, response) => {
        fetchMock.mockImplementation(async () => response());

        const error = downloadGifFile(makeGif({ original: 1000, downsized: 500 }));
        await expect(error).rejects.toBeInstanceOf(GifDownloadError);
        await expect(error).rejects.toMatchObject({ reason: "failed" });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("takes the GIF type with parameters and in any case", async () => {
        fetchMock.mockResolvedValueOnce(gifResponse(1000, { "Content-Type": "Image/GIF; charset=binary" }));
        await expect(downloadGifFile(makeGif({ original: 1000 }))).resolves.toBeInstanceOf(File);
    });

    it("fails when the network does, keeping the cause", async () => {
        const cause = new TypeError("Failed to fetch");
        fetchMock.mockRejectedValueOnce(cause);
        await expect(downloadGifFile(makeGif({ original: 1000 }))).rejects.toMatchObject({ reason: "failed", cause });
    });

    it("rejects with the abort reason when aborted", async () => {
        const controller = new AbortController();
        fetchMock.mockImplementation(async (_, init) => {
            controller.abort();
            throw init?.signal?.reason;
        });
        const download = downloadGifFile(makeGif({ original: 1000 }), { signal: controller.signal });
        await expect(download).rejects.toMatchObject({ name: "AbortError" });
        await expect(download).rejects.not.toBeInstanceOf(GifDownloadError);
    });
});
