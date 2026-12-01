/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Telement's sticker packs, as spec image packs (MSC2545): what the Stickers tab, the pack preview, Settings › Stickers,
 * the pack editor and the suggestions while typing build on. The views use what comes first; the rest is there for the
 * parts still to come.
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
export { MAX_STICKER_EMOJI } from "./stickerEmoji";
export {
    ImagePackWriter,
    MAX_PACK_CONTENT_BYTES,
    MAX_STICKERS_PER_PACK,
    packContentSize,
    PackPermissionError,
    type PackWriteResult,
} from "./ImagePackWriter";
export { type ImagePackContent } from "./imagePackEvents";
export { applyPackEdits, type EditedSticker, type PackEdits } from "./packEdits";
export { preparePackIcon, prepareStickerImage, StickerImageError, StickerImageProblem } from "./prepareStickerImage";
export { uploadStickerImage } from "./uploadStickerImage";
export { confirmPackDeletion } from "./confirmPackDeletion";

/** @knipignore - the rest of the packs' API, for what comes after them */
export {
    ImagePackEventType,
    ImagePackRoomsEventType,
    LEGACY_USER_PACK_EVENT_TYPE,
    PACK_IMPORT_FIELD,
    PACK_SOURCE_FIELD,
    STICKER_EMOJI_FIELD,
    type ImagePackImage,
    type ImagePackMeta,
    type ImagePackRoomsContent,
    type ImagePackRoomsEntry,
    type ImagePackUsage,
    type PackImportReference,
    type PackSourceReference,
} from "./imagePackEvents";
/** @knipignore - the rest of the packs' API, for what comes after them */
export {
    isStickerImage,
    isValidShortcode,
    parseImagePackContent,
    parseImagePackEvent,
    pickPackCopy,
    type PackImage,
    type ParsedImagePack,
} from "./parseImagePack";
/** @knipignore - the rest of the packs' API, for what comes after them */
export { ImagePackRoomType, isImagePackRoom } from "./imagePackRoom";
export { type EnabledPack, imagePackKey } from "./ImagePackStore";
/** @knipignore - the rest of the packs' API, for what comes after them */
export { type StickerPackReference } from "./ImagePackStore";
export { canEditPacks } from "./ImagePackWriter";
/** @knipignore - the rest of the packs' API, for what comes after them */
export { type NewPack, type NewSticker, type PackLocation } from "./ImagePackWriter";
/** @knipignore - the rest of the packs' API, for what comes after them */
export {
    LARGE_ANIMATED_BYTES,
    MAX_ANIMATED_BYTES,
    MAX_ANIMATED_SIDE,
    type PreparedStickerImage,
} from "./prepareStickerImage";
/** @knipignore - the rest of the packs' API, for what comes after them */
export { buildStickerContent, type SendStickerOptions } from "./sendSticker";
/** @knipignore - the rest of the packs' API, for what comes after them */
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
export { stickerMatchesEmoji } from "./stickerEmoji";
export { type ComposerMessage, emojiOfMessage } from "./messageEmoji";
/** @knipignore - the rest of the packs' API, for what comes after them */
export { withStickerEmoji } from "./stickerEmoji";
/** @knipignore - Telegram import's API, for the entry points the user is still picking */
export {
    MAX_STICKER_ZIP_BYTES,
    parseStickerZip,
    type ParsedStickerZip,
    type SkippedStickers,
    StickerZipError,
    StickerZipProblem,
    type TelegramStickerKind,
    type TelegramStickerType,
    type ZipSticker,
} from "./parseStickerZip";
/** @knipignore - Telegram import's API, for the entry points the user is still picking */
export {
    findImportedPacks,
    importStickerPack,
    PackAlreadyImportedError,
    type PreparedStickerImport,
    prepareStickerPackImport,
    StickerImportNote,
    type StickerImportOptions,
    type StickerImportProgress,
    type StickerImportResult,
    type StickerPackDraft,
} from "./importStickerPack";
