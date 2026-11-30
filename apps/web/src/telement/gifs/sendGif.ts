/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type IEventRelation, type MatrixEvent, type Room, THREAD_RELATION_TYPE } from "matrix-js-sdk/src/matrix";
import type { ImageInfo, MediaEventContent } from "matrix-js-sdk/src/types";

import ContentMessages from "../../ContentMessages";
import dis from "../../dispatcher/dispatcher";
import { _t } from "../../languageHandler";
import SettingsStore from "../../settings/SettingsStore";
import { TimelineRenderingType } from "../../contexts/RoomContext";
import { doMaybeLocalRoomAction } from "../../utils/local-room";
import { downloadGifFile, GIF_BODY } from "./downloadGifFile";
import type { GiphyGif } from "./parseGiphyResponse";

/** GIPHY's GIFs are animated. Element reads only MSC4230's flag, and mautrix, gomuks and ruma only the stable one. */
const GIF_INFO: Partial<ImageInfo> = { "is_animated": true, "org.matrix.msc4230.is_animated": true };

export interface SendGifOptions {
    /** The thread to send the GIF in, if any. */
    threadId?: string | null;
    /** The message the GIF replies to, if any. */
    replyTo?: MatrixEvent;
    /**
     * Where the GIF was picked, whose reply preview goes once it is sent: by default the thread when there is one, else
     * the room.
     */
    context?: TimelineRenderingType;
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
 * Sends a GIF from GIPHY to a room, or to a thread of it, as a reply if asked, as a copy uploaded to the homeserver:
 * an `m.image` that every Matrix client shows, encrypted in an encrypted room, with the body "GIF". A local room (a chat
 * not yet created) gets it once it exists. As the composer does with a message, it clears the reply being written and
 * scrolls to the bottom at once, as the GIF takes a moment to download.
 *
 * Unlike Element's uploads it asks for no confirmation. The room's upload bar says "Preparing GIF…" while the GIF
 * downloads, and its cancel button stops the download, then shows the upload; Element's dialog says when it fails.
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
    if (client.isGuest()) {
        dis.dispatch({ action: "require_registration" });
        return undefined;
    }

    const context = options.context ?? (options.threadId ? TimelineRenderingType.Thread : TimelineRenderingType.Room);
    if (options.replyTo) dis.dispatch({ action: "reply_to_event", event: null, context });
    if (SettingsStore.getValue("scrollToBottomOnMessageSent")) {
        dis.dispatch({ action: "scroll_to_bottom", timelineRenderingType: context });
    }

    const contentMessages = ContentMessages.sharedInstance();
    const relation = options.threadId ? threadRelation(room, options.threadId) : undefined;
    const upload = contentMessages.prepareUpload(room.roomId, GIF_BODY, _t("telement|gifs|preparing"), relation);
    let file: File;
    try {
        await contentMessages.ensureMediaConfigFetched(client);
        file = await downloadGifFile(gif, {
            uploadLimit: contentMessages.getUploadLimit(),
            signal: upload.abortController.signal,
        });
    } catch (e) {
        contentMessages.discardPreparedUpload(upload);
        if (upload.cancelled) return undefined;
        throw e;
    }

    return doMaybeLocalRoomAction(
        room.roomId,
        (roomId) => {
            // A chat created meanwhile has its own upload bar
            const prepared = roomId === upload.roomId ? upload : undefined;
            if (!prepared) contentMessages.discardPreparedUpload(upload);
            return contentMessages.sendContentToRoom(
                file,
                roomId,
                relation,
                client,
                options.replyTo,
                undefined,
                GIF_INFO,
                prepared,
            );
        },
        client,
    );
}
