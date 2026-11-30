/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MatrixClient, UploadOpts } from "matrix-js-sdk/src/matrix";
import type { ImageInfo } from "matrix-js-sdk/src/types";

import ContentMessages from "../../ContentMessages";
import { type PreparedStickerImage, StickerImageError, StickerImageProblem } from "./prepareStickerImage";
import { stickerDisplaySize } from "./stickerSize";

/**
 * Uploads a prepared sticker image, unencrypted as pack images must be readable in every room, and returns its URL and
 * the `info` its pack keeps: the display size (half the file's, 256 at most), both animated flags, and a thumbnail,
 * which is the sticker itself when still and its first frame when animated.
 *
 * @param uploadLimit - The server's upload limit, if known; ContentMessages' by default.
 * @throws StickerImageProblem when a file is above the upload limit
 * @knipignore - for the pack editor, which comes next
 */
export async function uploadStickerImage(
    client: MatrixClient,
    prepared: PreparedStickerImage,
    {
        uploadLimit = ContentMessages.sharedInstance().getUploadLimit(),
        progressHandler,
        abortController,
    }: Pick<UploadOpts, "progressHandler" | "abortController"> & { uploadLimit?: number | null } = {},
): Promise<{ url: string; info: ImageInfo }> {
    const files = [prepared.file, prepared.still?.file].filter((file): file is Blob => file !== undefined);
    if (uploadLimit !== null && files.some((file) => file.size > uploadLimit)) {
        throw new StickerImageProblem(StickerImageError.TooLarge);
    }

    const { file, still } = prepared;
    const upload = (blob: Blob, opts?: Pick<UploadOpts, "progressHandler">): Promise<string> =>
        client
            .uploadContent(blob, { type: blob.type, includeFilename: false, abortController, ...opts })
            .then((response) => response.content_uri);
    const url = await upload(file, { progressHandler });

    const display = stickerDisplaySize(prepared.width, prepared.height);
    const info: ImageInfo = {
        ...display,
        "mimetype": file.type,
        "size": file.size,
        "is_animated": prepared.animated,
        "org.matrix.msc4230.is_animated": prepared.animated,
    };
    if (still) {
        info.thumbnail_url = await upload(still.file);
        info.thumbnail_info = { w: still.width, h: still.height, mimetype: still.file.type, size: still.file.size };
    } else {
        info.thumbnail_url = url;
        info.thumbnail_info = { ...display, mimetype: file.type, size: file.size };
    }
    return { url, info };
}
