/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { beforeAll, describe, expect, it } from "vitest";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";

import type {
    planStickerPackImport as planStickerPackImportType,
    uploadImportedSticker as uploadImportedStickerType,
} from "./importStickerPack";
import type { parseStickerZip as parseStickerZipType } from "./parseStickerZip";
import { fakeWebp, manifestSticker, telegramManifest, telegramStickersZip } from "./__mocks__/telegramStickersZip";

let planStickerPackImport: typeof planStickerPackImportType;
let uploadImportedSticker: typeof uploadImportedStickerType;
let parseStickerZip: typeof parseStickerZipType;

/**
 * A zip made by the telegram-stickers-zip bot's own code: a still 100×100 icon, still 512×512 (😀) and 512×384 (👍)
 * stickers, an animated one (🐱, Telement's hand-made test animation) and a video one (that animation at 512×300, as
 * Telement converts it).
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
        getDomain: () => "example.org",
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
        ({ planStickerPackImport, uploadImportedSticker } = await import("./importStickerPack"));
        ({ parseStickerZip } = await import("./parseStickerZip"));
    });

    it("imports a zip the bot made: still and video stickers as they are, animated ones converted", async () => {
        const { client, uploaded } = uploadingClient();
        const parsed = await parseStickerZip(await botFixture());
        const [pack] = planStickerPackImport(client, parsed);
        expect(pack.name).toBe('Telement <fixture> & "friends"');
        await expect(sizeOf(pack.icon!)).resolves.toEqual([100, 100]);

        const stickers = await Promise.all(
            pack.stickers.map((sticker) =>
                uploadImportedSticker(client, sticker.blob, { abortController: new AbortController() }),
            ),
        );

        expect(stickers.map(({ info }) => [info.w, info.h, info.mimetype, info.is_animated])).toEqual([
            [256, 256, "image/webp", false],
            [256, 256, "video/webm", true],
            [256, 150, "video/webm", true],
            [256, 192, "image/webp", false],
        ]);
        // Telegram's still stickers are 512px WebP already, and its video stickers WebM, so their files go up untouched
        const [still, animated, video, otherStill] = stickers.map((sticker) => uploaded(sticker.url));
        expect([still, video, otherStill]).toEqual([
            parsed.stickers[0].blob,
            parsed.stickers[2].blob,
            parsed.stickers[3].blob,
        ]);
        expect(animated.type).toBe("video/webm");
        expect([stickers[0].info.thumbnail_url, stickers[3].info.thumbnail_url]).toEqual([
            stickers[0].url,
            stickers[3].url,
        ]);
        // Animated and video stickers carry the still of their first frame
        for (const sticker of [stickers[1], stickers[2]]) {
            expect(sticker.info.thumbnail_url).not.toBe(sticker.url);
            expect(sticker.info.is_animated).toBe(true);
            expect(uploaded(sticker.info.thumbnail_url!).type).toBe("image/webp");
        }
        await expect(sizeOf(uploaded(stickers[2].info.thumbnail_url!))).resolves.toEqual([256, 150]);
    });

    it("keeps a small sticker, such as a custom emoji, at its own size, and refuses one that doesn't decode", async () => {
        const { client, uploaded } = uploadingClient();
        const emoji = await drawnWebp(100, 100);
        const zip = telegramStickersZip(
            telegramManifest({
                sticker_type: "custom_emoji",
                stickers: [manifestSticker("001.webp", { width: 100, height: 100 }), manifestSticker("002.webp")],
            }),
            { "001.webp": emoji, "002.webp": fakeWebp("broken") },
        );
        const [pack] = planStickerPackImport(client, await parseStickerZip(zip));
        const upload = (blob: Blob): ReturnType<typeof uploadImportedSticker> =>
            uploadImportedSticker(client, blob, { abortController: new AbortController() });

        const sticker = await upload(pack.stickers[0].blob);

        // Shown at half its size, as every sticker is, so that it stays sharp on a 2× screen
        expect(sticker.info).toMatchObject({ w: 50, h: 50, mimetype: "image/webp" });
        expect(uploaded(sticker.url).size).toBe(emoji.length);
        await expect(sizeOf(uploaded(sticker.url))).resolves.toEqual([100, 100]);
        await expect(upload(pack.stickers[1].blob)).rejects.toMatchObject({ reason: "undecodable" });
    });
});
