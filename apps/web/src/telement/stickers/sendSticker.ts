/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    EventType,
    type IContent,
    type ISendEventResponse,
    KnownMembership,
    type MatrixClient,
    type Room,
} from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import type { ImageInfo, StickerEventContent } from "matrix-js-sdk/src/types";

import dis from "../../dispatcher/dispatcher";
import { addReplyToMessageContent } from "../../utils/Reply";
import { attachMentions } from "../../utils/messages";
import { doMaybeLocalRoomAction } from "../../utils/local-room";
import { calculateRoomVia } from "../../utils/permalinks/Permalinks";
import { type ImageSourcePackReference, ImageSourcePacksField, PACK_SNAPSHOT_FIELD } from "./imagePackEvents";
import { isReferenceablePackRoom } from "./imagePackRoom";
import { ImagePackStore } from "./ImagePackStore";
import { addRecentSticker, type StickerEntry } from "./stickerCollections";
import { isVideoSticker } from "./stickerAnimation";
import { stickerDisplaySize } from "./stickerSize";
import { animatedFlags, readAnimatedFlag } from "../media/animatedFlags";
import { clearReplyAndScroll, type ComposerSendOptions } from "../composer/clearReplyAndScroll";

/** Where and how {@link sendSticker} sends a sticker. */
export interface SendStickerOptions extends ComposerSendOptions {
    /** The sticker image's size as loaded, for a sticker whose info has none, as Element would assume 500×500. */
    loadedSize?: { width: number; height: number };
}

/**
 * MSC4459's reference to the sticker's pack, only for a pack in a public or knockable room, as the MSC asks: naming a
 * private pack, such as one in the user's own pack room, would tell others of a room they can't join. A sticker from
 * the user's copy of a shared pack names the original, and a shared pack's reference names its snapshot too, which
 * Telement shows the pack from without joining its room.
 */
function packReference(client: MatrixClient, sticker: StickerEntry): ImageSourcePackReference | undefined {
    const source = sticker.source;
    if (!source) return undefined;
    const pack = ImagePackStore.of(client).getPack(source.room_id, source.state_key);
    const original = pack?.copiedFrom;
    if (original?.via) {
        const originalRoom = client.getRoom(original.roomId);
        const joined = originalRoom?.getMyMembership() === KnownMembership.Join;
        if (joined && !isReferenceablePackRoom(originalRoom)) return undefined;
        return {
            room_id: original.roomId,
            via: original.via,
            state_key: original.stateKey,
            shortcode: source.shortcode,
            ...(original.snapshot && { [PACK_SNAPSHOT_FIELD]: original.snapshot }),
        };
    }

    const room = client.getRoom(source.room_id);
    if (room?.getMyMembership() !== KnownMembership.Join || !isReferenceablePackRoom(room)) return undefined;
    return {
        room_id: source.room_id,
        via: calculateRoomVia(room),
        state_key: source.state_key,
        shortcode: source.shortcode,
        ...(pack?.snapshot && { [PACK_SNAPSHOT_FIELD]: pack.snapshot.url }),
    };
}

function stickerInfo(sticker: StickerEntry, loadedSize?: SendStickerOptions["loadedSize"]): ImageInfo {
    const info: ImageInfo = { ...sticker.info };
    if ((info.w === undefined || info.h === undefined) && loadedSize) {
        Object.assign(info, stickerDisplaySize(loadedSize.width, loadedSize.height));
    }

    // Both flags, whichever the sticker had; a video sticker moves whatever it says
    const animated = readAnimatedFlag(info) ?? (isVideoSticker(info) || undefined);
    if (animated !== undefined) Object.assign(info, animatedFlags(animated));

    // The spec asks for a thumbnail and allows the sticker itself as one; an animated sticker's would move
    if (!info.thumbnail_url && !info.thumbnail_file && animated !== true) {
        info.thumbnail_url = sticker.url;
        info.thumbnail_info = Object.fromEntries(
            (["w", "h", "mimetype", "size"] as const)
                .filter((key) => info[key] !== undefined)
                .map((key) => [key, info[key]]),
        );
    }
    return info;
}

/**
 * The content of an `m.sticker` sending a sticker: its body and info as the spec says (missing sizes filled in, both
 * animated flags, a thumbnail), the pack it came from when that may be named, mentions and the reply. A thread's
 * relation is added when it is sent.
 */
export function buildStickerContent(
    room: Room,
    sticker: StickerEntry,
    { replyTo, loadedSize }: Pick<SendStickerOptions, "replyTo" | "loadedSize"> = {},
): StickerEventContent & IContent {
    const content: StickerEventContent & IContent = {
        body: sticker.body || sticker.source?.shortcode || "",
        url: sticker.url,
        info: stickerInfo(sticker, loadedSize),
    };
    const reference = packReference(room.client, sticker);
    if (reference) content[ImageSourcePacksField.Unstable] = { [sticker.url]: reference };
    attachMentions(room.client.getSafeUserId(), content, null, replyTo);
    if (replyTo) addReplyToMessageContent(content, replyTo);
    return content;
}

/**
 * Sends a sticker to a room, or to a thread of it, as a reply if asked. A local room (a chat not yet created) gets it
 * once it exists. As the composer does with a message, it clears the reply being written and scrolls to the bottom
 * once the sticker is queued, and the sticker goes first among the recent ones.
 */
export function sendSticker(
    room: Room,
    sticker: StickerEntry,
    options: SendStickerOptions = {},
): Promise<ISendEventResponse> {
    const client = room.client;
    const content = buildStickerContent(room, sticker, options);
    const sent = doMaybeLocalRoomAction(
        room.roomId,
        (roomId) => client.sendEvent(roomId, options.threadId ?? null, EventType.Sticker, content),
        client,
    );

    clearReplyAndScroll(options);
    dis.dispatch({ action: "message_sent" });
    addRecentSticker(client, sticker).catch((e) => logger.warn("Failed to update the recent stickers", e));
    return sent;
}
