/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    type IEventRelation,
    type MatrixClient,
    type MatrixEvent,
    MsgType,
    type Room,
    THREAD_RELATION_TYPE,
} from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import type { ImageInfo, MediaEventContent } from "matrix-js-sdk/src/types";

import ContentMessages from "../../ContentMessages";
import dis from "../../dispatcher/dispatcher";
import { _t } from "../../languageHandler";
import { type RoomUpload } from "../../models/RoomUpload";
import { mediaFromMxc } from "../../customisations/Media";
import { doMaybeLocalRoomAction } from "../../utils/local-room";
import { attachMentions, attachRelation } from "../../utils/messages";
import { addReplyToMessageContent } from "../../utils/Reply";
import { animatedFlags } from "../media/animatedFlags";
import { compressForSending } from "../media/compressForSending";
import { clearReplyAndScroll, type ComposerSendOptions } from "../composer/clearReplyAndScroll";
import { downloadGifFile, GIF_BODY } from "./downloadGifFile";
import { keepSentGif } from "./gifLibrary";
import type { GiphyGif } from "./parseGiphyResponse";
import { addSavedGif, type SavedGif } from "./savedGifs";

/** GIPHY's GIFs are animated. */
const GIF_INFO: Partial<ImageInfo> = animatedFlags(true);

/** Where and how a GIF is sent. */
export type SendGifOptions = ComposerSendOptions;

/** A GIF's file, made while the upload bar said so, and that upload, which the file's upload takes over. */
interface PreparedGif {
    upload: RoomUpload;
    file: File;
}

/**
 * The relation of a message in a thread as the thread's composer makes it, with the fallback reply to the thread's
 * latest message for clients without threads, so that a GIF's upload shows in the thread's upload bar.
 */
function threadRelation(room: Room, threadId: string): IEventRelation {
    const thread = room.getThread(threadId);
    const lastReply = thread?.lastReply((event) => event.isRelation(THREAD_RELATION_TYPE.name) && !event.status);
    return {
        "rel_type": THREAD_RELATION_TYPE.name,
        "event_id": threadId,
        "is_falling_back": true,
        "m.in_reply_to": { event_id: lastReply?.getId() ?? threadId },
    };
}

/**
 * Does at once what the composer does with a message: clears the reply being written and scrolls to the bottom, as a
 * GIF may take a moment. A guest is asked to register instead, and false returned.
 */
function startSending(client: MatrixClient, options: SendGifOptions): boolean {
    if (client.isGuest()) {
        dis.dispatch({ action: "require_registration" });
        return false;
    }
    clearReplyAndScroll(options);
    return true;
}

/**
 * Makes a GIF's file while the room's upload bar says "Preparing GIF…", whose cancel button aborts `signal`.
 *
 * @returns the file and its upload, or undefined when it was cancelled
 */
async function prepareGif(
    roomId: string,
    relation: IEventRelation | undefined,
    makeFile: (signal: AbortSignal) => Promise<File>,
): Promise<PreparedGif | undefined> {
    const contentMessages = ContentMessages.sharedInstance();
    const upload = contentMessages.prepareUpload(roomId, GIF_BODY, _t("telement|gifs|preparing"), relation);
    try {
        return { upload, file: await makeFile(upload.abortController.signal) };
    } catch (e) {
        contentMessages.discardPreparedUpload(upload);
        if (upload.cancelled) return undefined;
        throw e;
    }
}

/** Uploads a prepared GIF as Element uploads a picture, encrypted in an encrypted room, with both animated flags. */
function uploadGif(
    client: MatrixClient,
    roomId: string,
    relation: IEventRelation | undefined,
    replyTo: MatrixEvent | undefined,
    { upload, file }: PreparedGif,
): Promise<MediaEventContent | undefined> {
    const contentMessages = ContentMessages.sharedInstance();
    // A chat created meanwhile has its own upload bar
    const prepared = roomId === upload.roomId ? upload : undefined;
    if (!prepared) contentMessages.discardPreparedUpload(upload);
    return contentMessages.sendContentToRoom(
        file,
        roomId,
        relation,
        client,
        replyTo,
        undefined,
        undefined,
        GIF_INFO,
        prepared,
    );
}

/**
 * Downloads a GIF from GIPHY and sends it to a room or thread as an uploaded `m.image`, without Element's upload
 * confirmation, then puts it first among the user's GIFs. The upload bar says "Preparing GIF…" while it downloads.
 *
 * @returns the content sent, or undefined when the upload failed or was cancelled, or a guest has to register first
 * @throws GifDownloadError when the GIF couldn't be downloaded from GIPHY, or is too large to send
 */
export async function sendGif(
    room: Room,
    gif: GiphyGif,
    options: SendGifOptions = {},
): Promise<MediaEventContent | undefined> {
    const client = room.client;
    if (!startSending(client, options)) return undefined;

    const contentMessages = ContentMessages.sharedInstance();
    const relation = options.threadId ? threadRelation(room, options.threadId) : undefined;
    const prepared = await prepareGif(room.roomId, relation, async (signal) => {
        await contentMessages.ensureMediaConfigFetched(client);
        const file = await downloadGifFile(gif, { uploadLimit: contentMessages.getUploadLimit(), signal });
        return compressForSending(file, signal);
    });
    if (!prepared) return undefined;

    const sent = await doMaybeLocalRoomAction(
        room.roomId,
        (roomId) => uploadGif(client, roomId, relation, options.replyTo, prepared),
        client,
    );
    if (sent) {
        await keepSentGif(client, sent, prepared.file).catch((e) =>
            logger.warn("Failed to add a sent GIF to the user's GIFs", e),
        );
    }
    return sent;
}

/** Downloads one of the user's GIFs from their homeserver, to send an encrypted copy of it. */
async function downloadSavedGif(client: MatrixClient, gif: SavedGif, signal: AbortSignal): Promise<File> {
    const response = await mediaFromMxc(gif.url, client).downloadSource();
    const blob = await response.blob();
    signal.throwIfAborted();
    return new File([blob], GIF_BODY, { type: gif.info.mimetype ?? "image/gif" });
}

/** The content of a message that sends one of the user's GIFs as it is, without uploading it again. */
function savedGifContent(
    client: MatrixClient,
    gif: SavedGif,
    relation: IEventRelation | undefined,
    replyTo: MatrixEvent | undefined,
): MediaEventContent {
    const content: MediaEventContent = {
        msgtype: MsgType.Image,
        body: GIF_BODY,
        url: gif.url,
        info: { ...gif.info, ...GIF_INFO },
    };
    attachMentions(client.getSafeUserId(), content, null, replyTo);
    attachRelation(content, relation);
    if (replyTo) addReplyToMessageContent(content, replyTo);
    return content;
}

/**
 * Sends one of the user's GIFs to a room as {@link sendGif} sends one from GIPHY, then puts it first among their GIFs.
 * The user's GIFs are unencrypted copies on their homeserver: an unencrypted room gets the copy itself, at once, and an
 * encrypted room an encrypted upload of it, which the upload bar shows as it would one from GIPHY.
 *
 * @returns the content sent, or undefined when it wasn't sent: the upload failed (Element's dialog says so) or was
 *   cancelled, the message failed (the timeline says so), or a guest has to register first
 * @throws when the GIF couldn't be downloaded from the homeserver
 */
export async function sendSavedGif(
    room: Room,
    gif: SavedGif,
    options: SendGifOptions = {},
): Promise<MediaEventContent | undefined> {
    const client = room.client;
    if (!startSending(client, options)) return undefined;

    const relation = options.threadId ? threadRelation(room, options.threadId) : undefined;
    const sent = await doMaybeLocalRoomAction(
        room.roomId,
        async (roomId): Promise<MediaEventContent | undefined> => {
            if (await client.getCrypto()?.isEncryptionEnabledInRoom(roomId)) {
                const prepared = await prepareGif(roomId, relation, (signal) => downloadSavedGif(client, gif, signal));
                return prepared && uploadGif(client, roomId, relation, options.replyTo, prepared);
            }
            const content = savedGifContent(client, gif, relation, options.replyTo);
            try {
                await client.sendMessage(roomId, options.threadId ?? null, content);
            } catch (e) {
                // The timeline shows the message as not sent, with a way to try again
                logger.warn("Failed to send one of the user's GIFs", e);
                return undefined;
            }
            dis.dispatch({ action: "message_sent" });
            return content;
        },
        client,
    );
    if (sent) {
        await addSavedGif(client, gif).catch((e) =>
            logger.warn("Failed to move a sent GIF first in the user's GIFs", e),
        );
    }
    return sent;
}
