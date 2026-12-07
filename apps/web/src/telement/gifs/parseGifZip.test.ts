/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";
import { strToU8, zipSync, type Zippable } from "fflate";

import { StickerZipError, StickerZipProblem } from "../stickers/parseStickerZip";
import { isGifZip, parseGifZip } from "./parseGifZip";

const MP4 = new Uint8Array([0, 0, 0, 24, ...strToU8("ftypisom"), 0, 0, 2, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
const GIF = strToU8("GIF89a and the rest");

const manifest = (gifs: unknown[], fields: object = {}): Uint8Array =>
    strToU8(
        JSON.stringify({
            format: "telegram-stickers-zip",
            version: 2,
            source: "telegram",
            content: "gifs",
            gifs,
            ...fields,
        }),
    );

const zip = (files: Zippable): Blob => new Blob([zipSync(files, { level: 0 }) as Uint8Array<ArrayBuffer>]);

async function problem(promise: Promise<unknown>): Promise<StickerZipError> {
    try {
        await promise;
    } catch (e) {
        if (e instanceof StickerZipProblem) return e.reason;
        throw e;
    }
    throw new Error("No problem");
}

describe("isGifZip", () => {
    it("tells the bot's zip of GIFs by its manifest", async () => {
        expect(await isGifZip(zip({ "manifest.json": manifest([]) }))).toBe(true);
    });

    it("leaves a sticker set's zip, another zip or another file to the sticker import", async () => {
        const stickers = strToU8(JSON.stringify({ format: "telegram-stickers-zip", version: 1, source: "telegram" }));
        expect(await isGifZip(zip({ "manifest.json": stickers }))).toBe(false);
        expect(await isGifZip(zip({ "manifest.json": manifest([], { content: "stickers" }) }))).toBe(false);
        expect(await isGifZip(zip({ "readme.txt": strToU8("hi") }))).toBe(false);
        expect(await isGifZip(new Blob(["not a zip"]))).toBe(false);
    });
});

describe("parseGifZip", () => {
    it("reads the GIFs the manifest lists, as MP4s or GIFs", async () => {
        const parsed = await parseGifZip(
            zip({
                "manifest.json": manifest([
                    { file: "001.mp4", width: 480, height: 270, duration: 3 },
                    { file: "002.gif", width: 320, height: 240, duration: 1 },
                ]),
                "001.mp4": MP4,
                "002.gif": GIF,
            }),
        );

        expect(parsed.skipped).toBe(0);
        expect(
            parsed.gifs.map(({ kind, width, height, duration, blob }) => [kind, width, height, duration, blob.type]),
        ).toEqual([
            ["mp4", 480, 270, 3, "video/mp4"],
            ["gif", 320, 240, 1, "image/gif"],
        ]);
    });

    it("leaves out GIFs described wrongly, missing, repeated or not the file they claim", async () => {
        const parsed = await parseGifZip(
            zip({
                "manifest.json": manifest([
                    { file: "001.mp4", width: 10, height: 10, duration: 1 },
                    { file: "001.mp4", width: 10, height: 10, duration: 1 },
                    { file: "002.mp4", width: 0, height: 10 },
                    { file: "003.mp4", width: 10, height: 10 },
                    { file: "004.gif", width: 10, height: 10 },
                    { file: "../evil.mp4", width: 10, height: 10 },
                ]),
                "001.mp4": MP4,
                "002.mp4": MP4,
                "004.gif": MP4,
            }),
        );

        expect(parsed.gifs).toHaveLength(1);
        expect(parsed.gifs[0].duration).toBe(1);
        expect(parsed.skipped).toBe(5);
    });

    it("refuses zips it can't import", async () => {
        expect(await problem(parseGifZip(new Blob(["nope"])))).toBe(StickerZipError.NotZip);
        expect(await problem(parseGifZip(zip({ "001.mp4": MP4 })))).toBe(StickerZipError.NoManifest);
        expect(await problem(parseGifZip(zip({ "manifest.json": strToU8("{") })))).toBe(StickerZipError.BadManifest);
        expect(await problem(parseGifZip(zip({ "manifest.json": manifest([]), "x.exe": MP4 })))).toBe(
            StickerZipError.BadEntry,
        );
        expect(await problem(parseGifZip(zip({ "manifest.json": manifest([{ file: "001.mp4" }]) })))).toBe(
            StickerZipError.Empty,
        );
        expect(
            await problem(parseGifZip(zip({ "manifest.json": manifest([]), "001.mp4": new Uint8Array(21_000_000) }))),
        ).toBe(StickerZipError.TooLarge);
    });
});
