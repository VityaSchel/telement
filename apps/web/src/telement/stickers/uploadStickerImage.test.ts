/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, expect, it, vi } from "vitest";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";

import { type PreparedStickerImage } from "./prepareStickerImage";
import { StickerImageErrorReason } from "./stickerImageError";
import { uploadStickerImage } from "./uploadStickerImage";

const problem = (reason: StickerImageErrorReason): object => expect.objectContaining({ reason });

describe("uploadStickerImage", () => {
    const client = (): MatrixClient =>
        ({
            uploadContent: vi.fn(async (blob: Blob) => ({ content_uri: `mxc://example.org/${blob.size}` })),
        }) as unknown as MatrixClient;

    const still: PreparedStickerImage = {
        file: new Blob([new Uint8Array(1000)], { type: "image/webp" }),
        width: 512,
        height: 300,
        animated: false,
    };

    const animated: PreparedStickerImage = {
        file: new Blob([new Uint8Array(3000)], { type: "image/gif" }),
        width: 400,
        height: 400,
        animated: true,
        still: { file: new Blob([new Uint8Array(200)], { type: "image/webp" }), width: 256, height: 256 },
    };

    it("uploads a still sticker unencrypted, without a file name, as its own thumbnail", async () => {
        const matrixClient = client();
        const progressHandler = vi.fn();

        const uploaded = await uploadStickerImage(matrixClient, still, { uploadLimit: null, progressHandler });

        expect(matrixClient.uploadContent).toHaveBeenCalledTimes(1);
        expect(matrixClient.uploadContent).toHaveBeenCalledWith(still.file, {
            type: "image/webp",
            includeFilename: false,
            abortController: undefined,
            progressHandler,
        });
        expect(uploaded).toEqual({
            url: "mxc://example.org/1000",
            info: {
                "w": 256,
                "h": 150,
                "mimetype": "image/webp",
                "size": 1000,
                "is_animated": false,
                "org.matrix.msc4230.is_animated": false,
                "thumbnail_url": "mxc://example.org/1000",
                "thumbnail_info": { w: 256, h: 150, mimetype: "image/webp", size: 1000 },
            },
        });
    });

    it("uploads an animated sticker's first frame as its thumbnail", async () => {
        const matrixClient = client();

        const uploaded = await uploadStickerImage(matrixClient, animated, { uploadLimit: 10_000 });

        expect(matrixClient.uploadContent).toHaveBeenCalledTimes(2);
        expect(uploaded).toEqual({
            url: "mxc://example.org/3000",
            info: {
                "w": 200,
                "h": 200,
                "mimetype": "image/gif",
                "size": 3000,
                "is_animated": true,
                "org.matrix.msc4230.is_animated": true,
                "thumbnail_url": "mxc://example.org/200",
                "thumbnail_info": { w: 256, h: 256, mimetype: "image/webp", size: 200 },
            },
        });
    });

    it("uploads nothing above the server's upload limit", async () => {
        const matrixClient = client();

        await expect(uploadStickerImage(matrixClient, animated, { uploadLimit: 2000 })).rejects.toEqual(
            problem(StickerImageErrorReason.TooLarge),
        );
        expect(matrixClient.uploadContent).not.toHaveBeenCalled();
    });
});
