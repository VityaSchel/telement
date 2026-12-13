/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { ImageInfo } from "matrix-js-sdk/src/types";

/**
 * The state event holding one image pack, under the spec's name (v1.19) and MSC2545's unstable one, which Cinny,
 * FluffyChat and Nheko still read and write. Telement reads both and writes both.
 */
export const ImagePackEventType = {
    Stable: "m.room.image_pack",
    Unstable: "im.ponies.room_emotes",
} as const;

/**
 * The account data listing the room packs a user has enabled in every room, under both names.
 */
export const ImagePackRoomsEventType = {
    Stable: "m.image_pack.rooms",
    Unstable: "im.ponies.emote_rooms",
} as const;

/**
 * A personal pack kept in account data, from MSC2545 before 2026-02. Telement only reads it.
 */
export const LEGACY_USER_PACK_EVENT_TYPE = "im.ponies.user_emotes";

/**
 * Where in an image's `info` Telement keeps the emoji of a sticker, 1 to 20 of them as in Telegram. `info` is copied
 * into every `m.sticker` sent from the pack, so the emoji travel with the sticker.
 */
export const STICKER_EMOJI_FIELD = "dev.hloth.telement.emoji";

/**
 * Where mautrix bridges describe a sticker bridged from another network, such as a Telegram sticker and its emoji.
 */
export const BRIDGED_STICKER_FIELD = "fi.mau.bridged_sticker";

/**
 * Where maunium's sticker picker importer keeps the emoji of a Telegram sticker.
 */
export const TELEGRAM_STICKER_FIELD = "net.maunium.telegram.sticker";

/**
 * MSC4389: an image's position in its pack, an integer; missing is 0.
 */
export const IMAGE_ORDER_FIELD = "fi.mau.msc4389.order";

/**
 * MSC4377: a pack's position among the enabled packs, a string compared lexicographically.
 */
export const PACK_ORDER_FIELD = "com.enovale.msc4377.order";

/**
 * Where a pack the user added from elsewhere says which pack it was copied from, in its `pack` part. The pack it came
 * from then shows as added, though the owner's later edits don't reach the copy.
 */
export const PACK_SOURCE_FIELD = "dev.hloth.telement.source";

/**
 * What {@link PACK_SOURCE_FIELD} holds: the room and state key of the pack a copy was made from, and for a shared pack,
 * the servers to join its room through and its snapshot, so that a sticker sent from the copy names the original.
 */
export interface PackSourceReference {
    room_id: string;
    state_key: string;
    via?: string[];
    [PACK_SNAPSHOT_FIELD]?: string;
}

/**
 * Telement: where a shared pack keeps the `mxc://` URL of its snapshot in the media repository, in its `pack` part, and
 * where a sticker sent from it names the snapshot, in its MSC4459 reference. A snapshot lets Telement show and copy the
 * pack without joining its room, which would show its members who added it (see `packSnapshot.ts`).
 */
export const PACK_SNAPSHOT_FIELD = "dev.hloth.telement.snapshot";

/**
 * What a shared pack keeps in {@link PACK_SNAPSHOT_FIELD}: its snapshot and the servers to join its room through.
 */
export interface PackSnapshotReference {
    url: string;
    via: string[];
}

/**
 * Telement: in the creation content of a room it made to share one pack, so that it is never taken for the user's
 * private pack room.
 */
export const SHARED_PACK_ROOM_FIELD = "dev.hloth.telement.shared_pack";

/**
 * Where a pack imported from another app says where from, in its `pack` part, so that importing the same set again can
 * be told.
 */
export const PACK_IMPORT_FIELD = "dev.hloth.telement.imported_from";

/**
 * What {@link PACK_IMPORT_FIELD} holds: the app a pack was imported from, such as `telegram`, the set's name there, and
 * which import made it, so that the packs of one import, the parts of a set split in several, can be told from those
 * of another import of the same set.
 */
export interface PackImportReference {
    source: string;
    name: string;
    /** A random ID of the import that made the pack, the same on all its parts; absent on packs recorded before. */
    import?: string;
    /** Which of the import's parts the pack is, from 1. */
    part?: number;
    /** How many parts the import made. */
    parts?: number;
}

/**
 * MSC4459: where a sticker says which pack each of its images came from, by `mxc://` URL.
 */
export const ImageSourcePacksField = {
    Stable: "m.image_source_packs",
    Unstable: "com.beeper.msc4459.image_source_packs",
} as const;

/**
 * MSC4459's reference from a sent image to the pack it came from.
 */
export interface ImageSourcePackReference {
    room_id: string;
    /** Servers to join the pack's room through. */
    via?: string[];
    state_key: string;
    shortcode: string;
    /** Telement: the pack's snapshot, which Telement shows and copies the pack from without joining its room. */
    [PACK_SNAPSHOT_FIELD]?: string;
}

/**
 * What a pack or an image is offered as. Unknown values are kept.
 */
export type ImagePackUsage = "emoticon" | "sticker" | (string & {});

/**
 * An image of a pack, keyed by its shortcode in {@link ImagePackContent.images}. Keys Telement doesn't know are kept
 * when it rewrites a pack.
 */
export interface ImagePackImage {
    url: string;
    body?: string;
    info?: ImageInfo;
    /** Only in the unstable copy, where it overrides the pack's usage. */
    usage?: ImagePackUsage[];
    [IMAGE_ORDER_FIELD]?: number;
    [key: string]: unknown;
}

/**
 * The `pack` part of a pack: its name, icon, usage and attribution.
 */
export interface ImagePackMeta {
    display_name?: string;
    avatar_url?: string;
    usage?: ImagePackUsage[];
    attribution?: string;
    [PACK_SOURCE_FIELD]?: PackSourceReference;
    [PACK_IMPORT_FIELD]?: PackImportReference;
    [PACK_SNAPSHOT_FIELD]?: PackSnapshotReference;
    [key: string]: unknown;
}

/**
 * The content of a pack state event, or of the legacy personal pack. Content without `images` is a deleted pack.
 */
export interface ImagePackContent {
    images?: Record<string, ImagePackImage>;
    pack?: ImagePackMeta;
    [key: string]: unknown;
}

/**
 * What the enabled-packs account data keeps for one pack. The spec reserves the object; clients should keep what they
 * don't know in it.
 */
export interface ImagePackRoomsEntry {
    [PACK_ORDER_FIELD]?: string;
    [key: string]: unknown;
}

/**
 * The enabled-packs account data: room ID → pack state key → entry.
 */
export interface ImagePackRoomsContent {
    rooms?: Record<string, Record<string, ImagePackRoomsEntry>>;
    [key: string]: unknown;
}

/**
 * What mautrix bridges put in {@link BRIDGED_STICKER_FIELD}.
 */
export interface BridgedStickerInfo {
    network?: string;
    id?: string;
    emoji?: string;
    pack_url?: string;
}

declare module "matrix-js-sdk/src/types" {
    export interface ImageInfo {
        /** Stable since spec v1.18; Element reads only MSC4230's unstable name. */
        is_animated?: boolean;
        [STICKER_EMOJI_FIELD]?: string[];
        [BRIDGED_STICKER_FIELD]?: BridgedStickerInfo;
    }

    export interface StateEvents {
        [ImagePackEventType.Stable]: ImagePackContent;
        [ImagePackEventType.Unstable]: ImagePackContent;
    }

    export interface AccountDataEvents {
        [ImagePackRoomsEventType.Stable]: ImagePackRoomsContent;
        [ImagePackRoomsEventType.Unstable]: ImagePackRoomsContent;
        [LEGACY_USER_PACK_EVENT_TYPE]: ImagePackContent;
    }
}
