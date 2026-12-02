/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { StickerItem } from "@element-hq/web-shared-components";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";

import { _t } from "../../../languageHandler";
import { mediaFromMxc } from "../../../customisations/Media";
import {
    type ImagePack,
    ImagePackSource,
    isAnimatedSticker,
    isVideoSticker,
    readStickerEmoji,
    type StickerEntry,
} from "../../../telement/stickers";

/** The size of the server's still of an animated sticker without one of its own: the picker's cells, at 2×. */
const STILL_SIZE = 128;

/**
 * A sticker as the sticker views show it: its image or video, its first frame when it is animated (the still it
 * carries as its thumbnail, else the server's thumbnail, which doesn't move, though for a video, which the server
 * can't make one of, none), and its emoji, else its text, as its name.
 */
export function stickerItem(client: MatrixClient, id: string, sticker: StickerEntry): StickerItem {
    const media = mediaFromMxc(sticker.url, client);
    const video = isVideoSticker(sticker.info);
    let stillSrc: string | null | undefined;
    if (video || isAnimatedSticker(sticker.info)) {
        // A thumbnail that is the sticker itself, as some clients send, isn't a still
        const still = sticker.info.thumbnail_url;
        if (still && still !== sticker.url) stillSrc = mediaFromMxc(still, client).srcHttp;
        else if (!video) stillSrc = media.getThumbnailOfSourceHttp(STILL_SIZE, STILL_SIZE);
    }
    const emoji = readStickerEmoji({ body: sticker.body, info: sticker.info });
    return {
        id,
        src: media.srcHttp ?? "",
        stillSrc: stillSrc ?? undefined,
        video: video || undefined,
        label: emoji.length > 0 ? emoji.join(" ") : sticker.body || _t("telement|stickers|sticker"),
    };
}

/**
 * A pack's icon as the sticker views show it: its own, else its room's avatar, which is drawn round as avatars are,
 * else its first sticker.
 */
export function packIcon(client: MatrixClient, pack: ImagePack): { src?: string; round: boolean } {
    const src = (pack.avatarUrl && mediaFromMxc(pack.avatarUrl, client).srcHttp) || undefined;
    let round = false;
    if (pack.roomId && !pack.content.pack?.avatar_url) {
        const avatar = client.getRoom(pack.roomId)?.getMxcAvatarUrl();
        round = !!avatar && avatar === pack.avatarUrl;
    }
    return { src, round };
}

/**
 * The packs in the order of the Telegram strip: this room's packs (and its spaces'), then the user's own and those
 * they enabled, then the legacy personal pack.
 */
export function packsInStripOrder(packs: ImagePack[]): ImagePack[] {
    const rank = (pack: ImagePack): number => {
        switch (pack.source) {
            case ImagePackSource.Room:
            case ImagePackSource.Space:
                return 0;
            case ImagePackSource.Enabled:
                return 1;
            default:
                return 2;
        }
    };
    return packs
        .map((pack, index) => ({ pack, index }))
        .sort((a, b) => rank(a.pack) - rank(b.pack) || a.index - b.index)
        .map(({ pack }) => pack);
}
