/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockPlatformPeg, unmockPlatformPeg } from "test-utils";

import type { CompressedMedia } from "../../BasePlatform";
import SettingsStore from "../../settings/SettingsStore";
import { blobIsAnimated } from "../../utils/Image";
import { canCompress, compressedCopy, compressForSending } from "./compressForSending";

vi.mock("../../utils/Image", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../utils/Image")>()),
    blobIsAnimated: vi.fn(async () => false),
}));

function fileOf(size: number, name: string, type: string): File {
    return new File([new Uint8Array(size)], name, { type, lastModified: 1234 });
}

function compressed(size: number, mimetype: string): CompressedMedia {
    return { data: new Uint8Array(size).fill(7), mimetype, width: 2560, height: 1440 };
}

describe("compressForSending", () => {
    const compressMedia = vi.fn<(kind: string, file: Blob) => Promise<CompressedMedia | null>>();

    beforeEach(() => {
        mockPlatformPeg({ compressMedia, supportsMediaCompression: () => true });
        vi.spyOn(SettingsStore, "getValue").mockImplementation((name) => name === "Media.compress");
    });

    afterEach(() => {
        compressMedia.mockReset();
        unmockPlatformPeg();
        vi.restoreAllMocks();
    });

    it("sends a screenshot as the smaller JPEG the helper made, named for its new type", async () => {
        compressMedia.mockResolvedValue(compressed(300, "image/jpeg"));
        const screenshot = fileOf(5_000_000, "Screenshot 2026-12-07.png", "image/png");

        const sent = await compressForSending(screenshot);

        expect(compressMedia).toHaveBeenCalledExactlyOnceWith("image", screenshot);
        expect(sent).toMatchObject({
            name: "Screenshot 2026-12-07.jpg",
            type: "image/jpeg",
            size: 300,
            lastModified: 1234,
        });
        expect(new Uint8Array(await sent.arrayBuffer())[0]).toBe(7);
    });

    it("re-encodes a GIF, keeping a name without an extension", async () => {
        compressMedia.mockResolvedValue(compressed(400, "image/gif"));

        const sent = await compressForSending(fileOf(1_600_000, "GIF", "image/gif"));

        expect(compressMedia).toHaveBeenCalledWith("gif", expect.any(File));
        expect(sent).toMatchObject({ name: "GIF", type: "image/gif", size: 400 });
    });

    it("sends the original when the helper's file isn't smaller", async () => {
        compressMedia.mockResolvedValue(compressed(700, "image/jpeg"));
        const photo = fileOf(700, "lake.jpg", "image/jpeg");

        expect(await compressForSending(photo)).toBe(photo);
    });

    it("sends the original when there is no helper, as in a browser, or it fails", async () => {
        const gif = fileOf(1000, "dance.gif", "image/gif");

        compressMedia.mockResolvedValue(null);
        expect(await compressForSending(gif)).toBe(gif);

        compressMedia.mockRejectedValue(new Error("gone"));
        expect(await compressForSending(gif)).toBe(gif);
    });

    it("leaves what isn't a still picture or a GIF, and everything when compression is off", async () => {
        const video = fileOf(1000, "clip.mp4", "video/mp4");
        const svg = fileOf(1000, "logo.svg", "image/svg+xml");
        expect(await compressForSending(video)).toBe(video);
        expect(await compressForSending(svg)).toBe(svg);

        vi.mocked(SettingsStore.getValue).mockReturnValue(false);
        const png = fileOf(1000, "a.png", "image/png");
        expect(await compressForSending(png)).toBe(png);
        expect(compressMedia).not.toHaveBeenCalled();
    });

    it("stops when the upload is cancelled while the helper runs", async () => {
        const controller = new AbortController();
        compressMedia.mockImplementation(async () => {
            controller.abort();
            return compressed(10, "image/gif");
        });

        await expect(compressForSending(fileOf(1000, "GIF", "image/gif"), controller.signal)).rejects.toThrow();
    });

    it("gives the helper's copy only when it is smaller, whatever the setting says", async () => {
        vi.mocked(SettingsStore.getValue).mockReturnValue(false);
        const screenshot = fileOf(5000, "shot.png", "image/png");

        compressMedia.mockResolvedValue(compressed(300, "image/jpeg"));
        expect(await compressedCopy(screenshot)).toMatchObject({ name: "shot.jpg", size: 300 });

        compressMedia.mockResolvedValue(compressed(5000, "image/jpeg"));
        expect(await compressedCopy(screenshot)).toBeNull();
        expect(await compressedCopy(fileOf(10, "clip.mp4", "video/mp4"))).toBeNull();
    });

    it("offers compression on Desktop for GIFs and still pictures only", async () => {
        expect(await canCompress(fileOf(10, "dance.gif", "image/gif"))).toBe(true);
        expect(await canCompress(fileOf(10, "lake.jpg", "image/jpeg"))).toBe(true);
        expect(await canCompress(fileOf(10, "shot.png", "image/png"))).toBe(true);
        expect(await canCompress(fileOf(10, "clip.mp4", "video/mp4"))).toBe(false);
        expect(await canCompress(fileOf(10, "logo.svg", "image/svg+xml"))).toBe(false);

        vi.mocked(blobIsAnimated).mockResolvedValueOnce(true);
        expect(await canCompress(fileOf(10, "spinner.png", "image/png"))).toBe(false);

        mockPlatformPeg({ compressMedia, supportsMediaCompression: () => false });
        expect(await canCompress(fileOf(10, "dance.gif", "image/gif"))).toBe(false);
    });
});
