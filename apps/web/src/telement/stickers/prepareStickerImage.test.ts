/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

import { MAX_VIDEO_BYTES } from "./loadStickerVideo";
import { MAX_ANIMATED_BYTES, prepareStickerImage, sniffStickerType } from "./prepareStickerImage";
import { StickerImageErrorReason } from "./stickerImageError";
import { convertTgsToWebm } from "./convertTgs";
import { fakeTgs, fakeWebm, header, text } from "./__mocks__/telegramStickersZip";

vi.mock("./convertTgs", () => ({ convertTgsToWebm: vi.fn() }));

const imagesDir = fileURLToPath(import.meta.resolve("../../../test/unit-tests/images"));
const fixture = (name: string, type = ""): Blob =>
    new Blob([fs.readFileSync(path.resolve(imagesDir, name)).slice()], { type });

const problem = (reason: StickerImageErrorReason): object => expect.objectContaining({ reason });

describe("sniffStickerType", () => {
    it.each([
        ["static-logo.png", "image/png"],
        ["animated-logo.apng", "image/png"],
        ["static-logo.gif", "image/gif"],
        ["animated-logo.gif", "image/gif"],
        ["static-logo.webp", "image/webp"],
        ["animated-logo.webp", "image/webp"],
    ])("reads %s as %s, whatever its file claims", async (name, type) => {
        await expect(sniffStickerType(fixture(name, "application/octet-stream"))).resolves.toBe(type);
    });

    it("reads WebM, as any file of EBML, and TGS, as any gzip, to be told apart once read", async () => {
        await expect(sniffStickerType(new Blob([fakeWebm("clip")]))).resolves.toBe("video/webm");
        await expect(sniffStickerType(new Blob([fakeTgs("lottie")]))).resolves.toBe("application/x-tgsticker");
    });

    it("reads no type from a JPEG or from text", async () => {
        await expect(sniffStickerType(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])]))).resolves.toBeUndefined();
        await expect(sniffStickerType(new Blob(["GIF"]))).resolves.toBeUndefined();
    });
});

describe("prepareStickerImage", () => {
    it("refuses a JPEG, whatever type it claims", async () => {
        const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])], { type: "image/png" });

        await expect(prepareStickerImage(jpeg)).rejects.toEqual(problem(StickerImageErrorReason.UnsupportedType));
    });

    it("refuses an animated image above 1 MB before decoding it", async () => {
        const gif = fixture("animated-logo.gif");
        const padded = new Blob([gif, new Uint8Array(MAX_ANIMATED_BYTES)], { type: "image/gif" });

        await expect(prepareStickerImage(padded)).rejects.toEqual(problem(StickerImageErrorReason.TooLarge));
    });

    it("refuses a video above 512 KB before reading it", async () => {
        const video = new Blob([fakeWebm("clip"), new Uint8Array(MAX_VIDEO_BYTES)]);

        await expect(prepareStickerImage(video)).rejects.toEqual(problem(StickerImageErrorReason.VideoTooLarge));
    });

    it("refuses an EBML file that isn't WebM, such as a Matroska video", async () => {
        await expect(prepareStickerImage(new Blob([header([[0x42, 0x82], text("matroska")])]))).rejects.toEqual(
            problem(StickerImageErrorReason.UnsupportedType),
        );
    });

    it("converts a TGS animation before reading it as a video, loading the converter only then", async () => {
        vi.mocked(convertTgsToWebm).mockResolvedValue(new Blob(["not a WebM"]));
        const tgs = new Blob([fakeTgs("lottie")]);
        const signal = new AbortController().signal;

        // The converted file is checked as a video sticker is
        await expect(prepareStickerImage(tgs, { upscale: false, signal })).rejects.toEqual(
            problem(StickerImageErrorReason.UnsupportedType),
        );
        expect(convertTgsToWebm).toHaveBeenCalledWith(expect.objectContaining({ type: "application/x-tgsticker" }), {
            upscale: false,
            signal,
        });
    });

    it("tells when the browser can't read the image", async () => {
        // happy-dom decodes no images
        await expect(prepareStickerImage(fixture("static-logo.png"))).rejects.toEqual(
            problem(StickerImageErrorReason.Undecodable),
        );
    });
});
