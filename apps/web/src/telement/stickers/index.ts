/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Telement's sticker packs, as spec image packs (MSC2545): what the Stickers tab, the pack preview, Settings › Stickers
 * and the pack editor build on.
 */

export {
    ImagePackEventType,
    ImagePackRoomsEventType,
    LEGACY_USER_PACK_EVENT_TYPE,
    PACK_SOURCE_FIELD,
    STICKER_EMOJI_FIELD,
    type ImagePackContent,
    type ImagePackImage,
    type ImagePackMeta,
    type ImagePackRoomsContent,
    type ImagePackRoomsEntry,
    type ImagePackUsage,
    type PackSourceReference,
} from "./imagePackEvents";
export {
    isStickerImage,
    isValidShortcode,
    parseImagePackContent,
    parseImagePackEvent,
    pickPackCopy,
    type PackImage,
    type ParsedImagePack,
} from "./parseImagePack";
export { ImagePackRoomType, isImagePackRoom } from "./imagePackRoom";
export {
    type EnabledPack,
    type ImagePack,
    ImagePackSource,
    ImagePackStore,
    ImagePackStoreEvent,
    imagePackKey,
    type StickerPackLookup,
    type StickerPackReference,
    StickerPackStatus,
} from "./ImagePackStore";
export { addStickerPack, moveLegacyPack, removeStickerPack } from "./stickerPackActions";
export {
    canEditPacks,
    ImagePackWriter,
    MAX_PACK_CONTENT_BYTES,
    MAX_STICKERS_PER_PACK,
    type NewPack,
    type NewSticker,
    packContentSize,
    type PackLocation,
    PackPermissionError,
    PackTooLargeError,
    type PackWriteResult,
} from "./ImagePackWriter";
export {
    LARGE_ANIMATED_BYTES,
    MAX_ANIMATED_BYTES,
    MAX_ANIMATED_SIDE,
    type PreparedStickerImage,
    prepareStickerImage,
    StickerImageError,
    StickerImageProblem,
} from "./prepareStickerImage";
export { buildStickerContent, sendSticker, type SendStickerOptions } from "./sendSticker";
export {
    addFavoriteSticker,
    addRecentSticker,
    clearRecentStickers,
    getFavoriteStickers,
    getRecentStickers,
    isFavoriteSticker,
    MAX_FAVORITE_STICKERS,
    MAX_RECENT_STICKERS,
    removeFavoriteSticker,
    type StickerEntry,
    stickerEntry,
    type StickerSource,
} from "./stickerCollections";
export {
    MAX_STICKER_EMOJI,
    normalizeEmoji,
    readStickerEmoji,
    stickerMatchesEmoji,
    withStickerEmoji,
} from "./stickerEmoji";
export { uploadStickerImage } from "./uploadStickerImage";
