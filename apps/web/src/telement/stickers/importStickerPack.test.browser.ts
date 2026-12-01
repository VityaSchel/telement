/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { beforeAll, describe, expect, it } from "vitest";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";

import type { prepareStickerPackImport as prepareStickerPackImportType } from "./importStickerPack";
import type { parseStickerZip as parseStickerZipType } from "./parseStickerZip";
import { fakeWebp, manifestSticker, telegramManifest, telegramStickersZip } from "./__mocks__/telegramStickersZip";

let prepareStickerPackImport: typeof prepareStickerPackImportType;
let parseStickerZip: typeof parseStickerZipType;

/**
 * A zip made by the telegram-stickers-zip bot's own code: a still 100×100 icon, still 512×512 (😀) and 512×384 (👍)
 * stickers, an animated one and a video one.
 */
async function botFixture(): Promise<Blob> {
    const response = await fetch(new URL("../../../test/unit-tests/stickers/Telement_fixture.zip", import.meta.url));
    return response.blob();
}

/** A still WebP of this size, drawn in the browser. */
async function drawnWebp(width: number, height: number): Promise<Uint8Array> {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#2481cc";
    context.fillRect(0, 0, width, height);
    const blob = await canvas.convertToBlob({ type: "image/webp" });
    return new Uint8Array(await blob.arrayBuffer());
}

async function sizeOf(blob: Blob): Promise<[number, number]> {
    const image = await createImageBitmap(blob);
    const size: [number, number] = [image.width, image.height];
    image.close();
    return size;
}

/** A client that keeps the files it is given to upload, each at `mxc://example.org/<its place>`. */
function uploadingClient(): { client: MatrixClient; uploaded: (url: string) => Blob } {
    const uploads: Blob[] = [];
    const client = {
        uploadContent: async (file: Blob) => {
            uploads.push(file);
            return { content_uri: `mxc://example.org/${uploads.length - 1}` };
        },
    } as unknown as MatrixClient;
    return { client, uploaded: (url) => uploads[Number(url.split("/").pop())] };
}

describe("importing a Telegram sticker zip", () => {
    beforeAll(async () => {
        // The emoji dependency reads Node's `process`, which the browser lacks
        Object.assign(globalThis, { process: { env: {} } });
        ({ prepareStickerPackImport } = await import("./importStickerPack"));
        ({ parseStickerZip } = await import("./parseStickerZip"));
    });

    it("decodes the WebP stickers and icon of a zip the bot made, and uploads them as they are", async () => {
        const { client, uploaded } = uploadingClient();
        const parsed = await parseStickerZip(await botFixture());

        const { packs, skipped } = await prepareStickerPackImport(client, parsed, { allowDuplicate: true });

        expect(skipped).toEqual({ animated: 1, video: 1, invalid: 0 });
        const [pack] = packs;
        expect(pack.name).toBe('Telement <fixture> & "friends"');
        const icon = uploaded(pack.avatarUrl!);
        expect(icon.type).toBe("image/webp");
        await expect(sizeOf(icon)).resolves.toEqual([100, 100]);
        expect(
            pack.stickers.map(({ emoji, info }) => [emoji, info.w, info.h, info.mimetype, info.is_animated]),
        ).toEqual([
            [["😀"], 256, 256, "image/webp", false],
            [["👍"], 256, 192, "image/webp", false],
        ]);
        // Telegram's still stickers are 512px WebP already, so the files go up untouched
        expect(pack.stickers.map((sticker) => uploaded(sticker.url))).toEqual(parsed.stickers.map((s) => s.blob));
        expect(pack.stickers.map((sticker) => sticker.info.thumbnail_url)).toEqual(pack.stickers.map((s) => s.url));
    });

    it("keeps a small sticker, such as a custom emoji, at its own size, and leaves out one that doesn't decode", async () => {
        const { client, uploaded } = uploadingClient();
        const emoji = await drawnWebp(100, 100);
        const zipFile = new Blob([emoji as Uint8Array<ArrayBuffer>]);
        const zip = telegramStickersZip(
            telegramManifest({
                sticker_type: "custom_emoji",
                stickers: [manifestSticker("001.webp", { width: 100, height: 100 }), manifestSticker("002.webp")],
            }),
            { "001.webp": emoji, "002.webp": fakeWebp("broken") },
        );

        const prepared = await prepareStickerPackImport(client, await parseStickerZip(zip), { allowDuplicate: true });

        expect(prepared).toMatchObject({
            skipped: { animated: 0, video: 0, invalid: 1 },
            notes: ["custom_emoji_as_stickers"],
        });
        const [sticker] = prepared.packs[0].stickers;
        expect(prepared.packs[0].stickers).toHaveLength(1);
        // Shown at half its size, as every sticker is, so that it stays sharp on a 2× screen
        expect(sticker.info).toMatchObject({ w: 50, h: 50, mimetype: "image/webp" });
        expect(uploaded(sticker.url).size).toBe(zipFile.size);
        await expect(sizeOf(uploaded(sticker.url))).resolves.toEqual([100, 100]);
    });
});
