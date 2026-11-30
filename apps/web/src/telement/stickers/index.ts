/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Telement's sticker packs, as spec image packs (MSC2545): what the Stickers tab, the pack preview, Settings › Stickers
 * and the pack editor build on. The views use what comes first; the rest is there for the parts still to come.
 */

export {
    type ImagePack,
    ImagePackSource,
    ImagePackStore,
    ImagePackStoreEvent,
    type StickerPackLookup,
    StickerPackStatus,
} from "./ImagePackStore";
export { addStickerPack, moveLegacyPack, removeStickerPack } from "./stickerPackActions";
export { PackTooLargeError } from "./ImagePackWriter";
export { sendSticker } from "./sendSticker";
export {
    clearRecentStickers,
    isFavoriteSticker,
    removeRecentSticker,
    type StickerEntry,
    stickerEntry,
    stickerEntryFromContent,
} from "./stickerCollections";
export { normalizeEmoji, readStickerEmoji } from "./stickerEmoji";
export { isAnimatedSticker, stickerAnimation, watchStickerAnimation } from "./stickerAnimation";
export { stickerTimelineSize } from "./stickerSize";
export { showStickerToast } from "./stickerToast";
export { toggleFavoriteSticker } from "./toggleFavoriteSticker";
export { openPackEditor } from "./openPackEditor";

/** @knipignore - for Settings › Stickers, the pack editor and the suggestions, which come next */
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
/** @knipignore - for Settings › Stickers, the pack editor and the suggestions, which come next */
export {
    isStickerImage,
    isValidShortcode,
    parseImagePackContent,
    parseImagePackEvent,
    pickPackCopy,
    type PackImage,
    type ParsedImagePack,
} from "./parseImagePack";
/** @knipignore - for Settings › Stickers, the pack editor and the suggestions, which come next */
export { ImagePackRoomType, isImagePackRoom } from "./imagePackRoom";
/** @knipignore - for Settings › Stickers, the pack editor and the suggestions, which come next */
export { type EnabledPack, imagePackKey, type StickerPackReference } from "./ImagePackStore";
/** @knipignore - for Settings › Stickers, the pack editor and the suggestions, which come next */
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
    type PackWriteResult,
} from "./ImagePackWriter";
/** @knipignore - for Settings › Stickers, the pack editor and the suggestions, which come next */
export {
    LARGE_ANIMATED_BYTES,
    MAX_ANIMATED_BYTES,
    MAX_ANIMATED_SIDE,
    type PreparedStickerImage,
    prepareStickerImage,
    StickerImageError,
    StickerImageProblem,
} from "./prepareStickerImage";
/** @knipignore - for Settings › Stickers, the pack editor and the suggestions, which come next */
export { buildStickerContent, type SendStickerOptions } from "./sendSticker";
/** @knipignore - for Settings › Stickers, the pack editor and the suggestions, which come next */
export {
    addFavoriteSticker,
    addRecentSticker,
    getFavoriteStickers,
    getRecentStickers,
    MAX_FAVORITE_STICKERS,
    MAX_RECENT_STICKERS,
    removeFavoriteSticker,
    type StickerSource,
} from "./stickerCollections";
/** @knipignore - for Settings › Stickers, the pack editor and the suggestions, which come next */
export { MAX_STICKER_EMOJI, stickerMatchesEmoji, withStickerEmoji } from "./stickerEmoji";
/** @knipignore - for Settings › Stickers, the pack editor and the suggestions, which come next */
export { uploadStickerImage } from "./uploadStickerImage";
/** @knipignore - for Settings › Stickers, the pack editor and the suggestions, which come next */
export { type PackEditorOpener } from "./openPackEditor";
