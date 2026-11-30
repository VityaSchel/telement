/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { EventType, type MatrixClient, type MatrixEvent, MsgType } from "matrix-js-sdk/src/matrix";
import type { ImageInfo, MediaEventContent } from "matrix-js-sdk/src/types";

import { MediaEventHelper } from "../../utils/MediaEventHelper";
import { addSavedGif, findSavedGif, type SavedGif } from "./savedGifs";

/**
 * Whether a message is a GIF the user can save: a picture that moves, as its flags say (Element reads only MSC4230's,
 * other clients the stable one), else a GIF file.
 */
export function isGifMessage(event: MatrixEvent): boolean {
    if (event.getType() !== EventType.RoomMessage || event.isRedacted()) return false;
    const content = event.getContent<MediaEventContent>();
    if (content.msgtype !== MsgType.Image || (!content.url && !content.file)) return false;
    const info: ImageInfo = content.info ?? {};
    return info.is_animated ?? info["org.matrix.msc4230.is_animated"] ?? info.mimetype === "image/gif";
}

/**
 * The user's copy of a GIF message, if they have one.
 */
export function findSavedGifOfMessage(client: MatrixClient, event: MatrixEvent): SavedGif | undefined {
    const content = event.getContent<MediaEventContent>();
    return findSavedGif(client, { url: content.url, info: content.info });
}

/**
 * The info a copy of the GIF keeps: an encrypted thumbnail can't go into account data, which isn't encrypted, so the
 * copy has none and its still comes from the server.
 */
function copyInfo(info: ImageInfo = {}): ImageInfo {
    if (!info.thumbnail_file) return { ...info };
    const { thumbnail_file: _file, thumbnail_info: _info, ...rest } = info;
    return rest;
}

/** Uploads an unencrypted copy of a GIF for the user's GIFs. */
async function uploadCopy(client: MatrixClient, file: Blob, content: MediaEventContent): Promise<SavedGif> {
    const { content_uri: url } = await client.uploadContent(file, {
        type: content.info?.mimetype ?? file.type,
        includeFilename: false,
    });
    return { url, body: content.body, info: copyInfo(content.info) };
}

/**
 * Adds a GIF from a chat to the user's GIFs. A GIF that isn't encrypted is kept as it is; an encrypted one is decrypted
 * and uploaded again, unencrypted, as the list is account data, which isn't encrypted either.
 *
 * @returns the oldest GIF, when it made room for this one
 */
export async function saveGifFromMessage(client: MatrixClient, event: MatrixEvent): Promise<SavedGif | undefined> {
    const content = event.getContent<MediaEventContent>();
    if (content.url) {
        return addSavedGif(client, { url: content.url, body: content.body, info: copyInfo(content.info) });
    }
    const media = new MediaEventHelper(event);
    try {
        return await addSavedGif(client, await uploadCopy(client, await media.sourceBlob.value, content));
    } finally {
        media.destroy();
    }
}

/**
 * Puts a GIF the user just sent first among their GIFs. Sent unencrypted, its upload is kept; sent encrypted, the copy
 * they already have, else an unencrypted upload of the same file.
 */
export async function keepSentGif(client: MatrixClient, content: MediaEventContent, file: Blob): Promise<void> {
    if (content.url) {
        await addSavedGif(client, { url: content.url, body: content.body, info: copyInfo(content.info) });
        return;
    }
    const kept = findSavedGif(client, { info: content.info });
    await addSavedGif(client, kept ?? (await uploadCopy(client, file, content)));
}
