/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { EventType, type MatrixEvent } from "matrix-js-sdk/src/matrix";
import type { ImageInfo } from "matrix-js-sdk/src/types";

import { mayBeAnimated } from "../../utils/Image";
import { readAnimatedFlag } from "../media/animatedFlags";

/**
 * Whether a sticker may move: a video sticker always does; any other as its info's flags say, else by its type.
 */
export function isAnimatedSticker(info: ImageInfo): boolean {
    return isVideoSticker(info) || (readAnimatedFlag(info) ?? mayBeAnimated(info.mimetype));
}

/**
 * Whether a sticker's file is a video, such as the WebM of a Telegram video sticker or of an animated one Telement
 * converted, which plays in a video element rather than an image.
 */
export function isVideoSticker(info?: ImageInfo): boolean {
    return info?.mimetype?.startsWith("video/") ?? false;
}

/** Whether an event is a sticker whose file is a video (see {@link isVideoSticker}). */
export function isVideoStickerEvent(event: MatrixEvent): boolean {
    return event.getType() === EventType.Sticker && isVideoSticker(event.getContent().info);
}

/**
 * The image that stands for a sticker where only an image fits, such as a pack's icon: the sticker itself, or for a
 * video sticker the still it carries as its thumbnail, if any.
 */
export function stickerImageUrl(sticker: { url: string; info: ImageInfo }): string | undefined {
    return isVideoSticker(sticker.info) ? stickerStill(sticker) : sticker.url;
}

/**
 * The still a sticker carries as its thumbnail. A thumbnail that is the sticker itself, as some clients send, isn't a
 * still.
 */
export function stickerStill(sticker: { url?: string; info?: ImageInfo }): string | undefined {
    const still = sticker.info?.thumbnail_url;
    return still && still !== sticker.url ? still : undefined;
}
