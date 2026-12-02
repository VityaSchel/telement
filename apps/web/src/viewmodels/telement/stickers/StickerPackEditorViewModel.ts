/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    BaseViewModel,
    type StickerPackEditorNote,
    type StickerPackEditorSticker,
    type StickerPackEditorViewModel as StickerPackEditorViewModelInterface,
    type StickerPackEditorViewSnapshot,
} from "@element-hq/web-shared-components";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";
import type { ImageInfo } from "matrix-js-sdk/src/types";
import { logger } from "matrix-js-sdk/src/logger";

import { _t } from "../../../languageHandler";
import Modal from "../../../Modal";
import QuestionDialog from "../../../components/views/dialogs/QuestionDialog";
import { mediaFromMxc } from "../../../customisations/Media";
import * as recentEmoji from "../../../emojipicker/recent";
import {
    applyPackEdits,
    confirmPackDeletion,
    type EditedSticker,
    type ImagePack,
    type ImagePackContent,
    type ImagePackMeta,
    ImagePackStore,
    ImagePackWriter,
    MAX_PACK_CONTENT_BYTES,
    MAX_STICKER_EMOJI,
    MAX_STICKERS_PER_PACK,
    packContentSize,
    type PackEdits,
    type PackLocation,
    PackPermissionError,
    PackTooLargeError,
    type PackWriteResult,
    preparePackIcon,
    type PreparedStickerImage,
    prepareStickerImage,
    showStickerToast,
    stickerAnimation,
    StickerImageError,
    StickerImageProblem,
    type StickerPackDraft,
    TGS,
    uploadImportedSticker,
    uploadStickerImage,
    watchStickerAnimation,
} from "../../../telement/stickers";
import { type PackEditorTarget } from "../../../telement/stickers/openPackEditor";
import { stickerItem } from "./stickerItem";

/** The share of what a pack can hold past which the editor says the pack is nearly full. */
const NEARLY_FULL = 0.9;
/** The size of the server's thumbnail of a pack's icon: 64px at 2×. */
const ICON_SIZE = 128;
/** How many stickers upload at once, so that a whole imported set doesn't hit the server's rate limit. */
const CONCURRENT_UPLOADS = 3;

export interface StickerPackEditorViewModelProps {
    client: MatrixClient;
    /** The pack to edit, or the room to create a pack in; without it, a new pack in the user's own pack room. */
    target?: PackEditorTarget;
    /**
     * An imported pack to review before saving: its name, and its icon and stickers, which upload as the editor opens,
     * more of its `pack` part to save with it, and the pack Done writes it over, for an update. Ignored when editing a
     * pack.
     */
    draft?: StickerPackDraft;
    /** Closes the editor, saying whether Done saved the pack. */
    onFinished: (saved: boolean) => void;
}

/** A sticker as the editor keeps it: in the pack, being uploaded, or failed. */
interface EditorSticker {
    id: string;
    /** Its shortcode, for a sticker the pack had. */
    shortcode?: string;
    url?: string;
    info?: ImageInfo;
    body?: string;
    emoji: string[];
    status: StickerPackEditorSticker["status"];
    progress?: number;
    error?: string;
    errorDescription?: string;
    /**
     * The image and the still of an animated one as picked, or the video (converted, for an animation) and its still,
     * shown while and after they upload.
     */
    preview?: { src: string; stillSrc?: string; video?: boolean };
    abort?: AbortController;
}

/** The image of the first sticker that isn't failed, which stands for a pack without an icon: a video's still. */
function firstStickerImage(stickers: StickerPackEditorSticker[]): string | undefined {
    const first = stickers.find((sticker) => sticker.status !== "failed");
    return (first?.video ? first.stillSrc : first?.src) || undefined;
}

/** What the user sees for an image that can't become a sticker. */
function problemText(error: unknown): string {
    if (!(error instanceof StickerImageProblem)) return _t("telement|stickers|upload_failed");
    switch (error.reason) {
        case StickerImageError.UnsupportedType:
            return _t("telement|stickers|image_unsupported");
        case StickerImageError.Undecodable:
            return _t("telement|stickers|image_unreadable");
        case StickerImageError.TooLarge:
            return _t("telement|stickers|image_too_large");
        case StickerImageError.TooBig:
            return _t("telement|stickers|image_too_big");
        case StickerImageError.VideoUnreadable:
            return _t("telement|stickers|video_unreadable");
        case StickerImageError.VideoTooLarge:
            return _t("telement|stickers|video_too_large");
        case StickerImageError.VideoTooBig:
            return _t("telement|stickers|video_too_big");
        case StickerImageError.VideoTooLong:
            return _t("telement|stickers|video_too_long");
        case StickerImageError.Unconvertible:
            return _t("telement|stickers|animation_unconvertible");
        case StickerImageError.NoEncoder:
            return _t("telement|stickers|animation_no_encoder");
    }
}

/** Why a sticker couldn't be added, as its tile says it, with the whole reason when the tile shortens it. */
function problem(error: unknown): Pick<EditorSticker, "error" | "errorDescription"> {
    const text = problemText(error);
    // The list of the types a sticker can be made from is too long for a tile
    if (error instanceof StickerImageProblem && error.reason === StickerImageError.UnsupportedType) {
        return { error: _t("telement|stickers|unsupported_file"), errorDescription: text };
    }
    return { error: text };
}

/** What the editor says of an imported set's stickers that couldn't be read from the zip and were left out, if any. */
function skippedNotice(skipped = 0): string | undefined {
    return skipped > 0 ? _t("telement|stickers|import_skipped", { count: skipped }) : undefined;
}

/**
 * View model of the sticker pack editor, for a new pack (in the user's own pack room, or in a room for its members), an
 * imported one to review, or one the user may change. It keeps the editor's changes until Done, which writes them in
 * one state event: a new pack with its stickers, or the changes applied to the pack as it is by then, so that another
 * device's change made meanwhile is kept (see {@link applyPackEdits}). Images added, and an imported pack's stickers as
 * it opens, are made into stickers and uploaded, a few at once, each with its progress, or why it failed. Closing with
 * changes asks first.
 */
export class StickerPackEditorViewModel
    extends BaseViewModel<StickerPackEditorViewSnapshot, StickerPackEditorViewModelProps>
    implements StickerPackEditorViewModelInterface
{
    private readonly writer: ImagePackWriter;
    /** The pack being edited, as it was when the editor opened; absent for a new pack. */
    private readonly pack?: ImagePack;
    private readonly before: PackEdits["before"];
    private readonly originalOrder: string[];
    /** More of a new pack's `pack` part, from its draft. */
    private readonly meta?: ImagePackMeta;
    /** The pack an imported one is saved over, for an update of a set imported before. */
    private readonly replaces?: PackLocation;
    private name: string;
    private avatarUrl?: string;
    private iconPreview?: string;
    private stickers: EditorSticker[];
    private nextId = 0;
    private busy = false;
    /** Set once the editor closes on its own, so that closing asks nothing more. */
    private finishing = false;
    private readonly objectUrls = new Set<string>();
    /** Uploads waiting for one of the {@link CONCURRENT_UPLOADS} to finish. */
    private readonly waitingUploads: Array<() => Promise<void>> = [];
    private runningUploads = 0;

    public constructor(props: StickerPackEditorViewModelProps) {
        const { client, target } = props;
        const pack =
            target?.stateKey !== undefined
                ? ImagePackStore.of(client).getPack(target.roomId, target.stateKey)
                : undefined;
        const draft = target?.stateKey === undefined ? props.draft : undefined;
        const name = pack?.name ?? draft?.name ?? "";
        const avatarUrl = pack?.content.pack?.avatar_url;
        super(props, {
            name,
            hasOwnIcon: !!avatarUrl,
            iconBusy: !!draft?.icon,
            stickers: [],
            maxEmoji: MAX_STICKER_EMOJI,
            recentEmoji: recentEmoji.get(),
            notice: skippedNotice(draft?.skipped),
            canAdd: true,
            note: { text: "", kind: "default" },
            canDelete: !!pack,
            canSave: false,
            busy: false,
            animation: stickerAnimation(),
        });
        this.writer = ImagePackWriter.of(client);
        this.pack = pack;
        this.meta = draft?.meta;
        this.replaces = draft?.replaces;
        this.name = name;
        this.avatarUrl = avatarUrl;
        const packStickers = (pack?.stickers ?? []).map((image): EditorSticker => ({
            id: image.shortcode,
            shortcode: image.shortcode,
            url: image.url,
            info: image.info,
            body: image.body,
            emoji: image.emoji,
            status: "ready",
        }));
        // A draft's stickers are new to the pack, so that closing asks before throwing them away, and upload from here
        const draftStickers = (draft?.stickers ?? []).map(({ blob, emoji }): [EditorSticker, Blob] => [
            {
                id: `new-${this.nextId++}`,
                emoji,
                status: "uploading",
                progress: 0,
                preview: this.pickedPreview(blob),
                abort: new AbortController(),
            },
            blob,
        ]);
        this.stickers = [...packStickers, ...draftStickers.map(([sticker]) => sticker)];
        this.originalOrder = packStickers.map((sticker) => sticker.id);
        this.before = {
            name: pack?.name ?? "",
            avatarUrl: pack?.content.pack?.avatar_url,
            emoji: Object.fromEntries(packStickers.map((sticker) => [sticker.shortcode!, sticker.emoji])),
        };
        // The set's icon shows at once when it is an image, and goes back to the first sticker if it can't be uploaded
        if (draft?.icon?.type.startsWith("image/")) this.iconPreview = this.objectUrl(draft.icon);
        this.refresh();

        this.disposables.track(watchStickerAnimation(() => this.snapshot.merge({ animation: stickerAnimation() })));
        this.disposables.track(() => {
            this.waitingUploads.length = 0;
            for (const sticker of this.stickers) sticker.abort?.abort();
            for (const url of this.objectUrls) URL.revokeObjectURL(url);
        });

        if (draft?.icon) {
            void this.uploadIcon(draft.icon, () => {
                this.iconPreview = undefined;
            });
        }
        for (const [sticker, blob] of draftStickers) this.queueUpload(sticker.id, blob, true);
    }

    /**
     * How a file shows as it is picked, before it is made ready: as the image or the video it is, while an animation
     * (TGS), which the browser can't show, shows once it is converted.
     */
    private pickedPreview(file: Blob): EditorSticker["preview"] {
        if (file.type === TGS || (file instanceof File && /\.tgs$/i.test(file.name))) return undefined;
        return { src: this.objectUrl(file), video: file.type.startsWith("video/") };
    }

    private objectUrl(blob: Blob): string {
        const url = URL.createObjectURL(blob);
        this.objectUrls.add(url);
        return url;
    }

    private edits(): PackEdits {
        const stickers: EditedSticker[] = this.stickers.flatMap((sticker) =>
            sticker.status === "ready" && sticker.url
                ? [{ shortcode: sticker.shortcode, url: sticker.url, info: sticker.info ?? {}, emoji: sticker.emoji }]
                : [],
        );
        return { before: this.before, name: this.name.trim(), avatarUrl: this.avatarUrl, stickers };
    }

    /** The content a save would write, from the pack as it opened, to tell how much room it takes. */
    private contentToSave(): ImagePackContent {
        const base: ImagePackContent = this.pack?.content ?? { images: {}, pack: { ...this.meta, usage: ["sticker"] } };
        return applyPackEdits(base, this.edits());
    }

    private hasChanges(): boolean {
        if (this.name.trim() !== this.before.name || this.avatarUrl !== this.before.avatarUrl) return true;
        const kept = this.stickers.filter((sticker) => sticker.status !== "failed");
        if (kept.length !== this.originalOrder.length) return true;
        return kept.some(
            (sticker, index) =>
                sticker.id !== this.originalOrder[index] ||
                sticker.emoji.join() !== (this.before.emoji[sticker.id] ?? []).join(),
        );
    }

    private note(count: number, size: number, uploading: boolean, needsEmoji: boolean): StickerPackEditorNote {
        if (size > MAX_PACK_CONTENT_BYTES) return { text: _t("telement|stickers|editor_too_large"), kind: "critical" };
        // Before how full the pack is, as it says why Done is off
        if (!uploading && needsEmoji) return { text: _t("telement|stickers|editor_needs_emoji"), kind: "default" };
        if (count >= MAX_STICKERS_PER_PACK) {
            return { text: _t("telement|stickers|editor_full", { max: MAX_STICKERS_PER_PACK }), kind: "default" };
        }
        if (size > MAX_PACK_CONTENT_BYTES * NEARLY_FULL) {
            return { text: _t("telement|stickers|editor_nearly_full", { count }), kind: "default" };
        }
        if (count === 0) return { text: _t("telement|stickers|editor_empty"), kind: "default" };
        if (!uploading && this.name.trim() === "") {
            return { text: _t("telement|stickers|editor_needs_name"), kind: "default" };
        }
        return { text: _t("telement|stickers|editor_count", { count, max: MAX_STICKERS_PER_PACK }), kind: "default" };
    }

    /**
     * Updates what depends on the stickers and the name: the tiles, the icon, the note and whether Done may save. A
     * sticker without emoji keeps the pack from being saved, as suggestions and search find stickers by their emoji.
     */
    private refresh(): void {
        const { client } = this.props;
        const stickers = this.stickers.map((sticker): StickerPackEditorSticker => {
            const entry = sticker.url
                ? { url: sticker.url, body: sticker.body ?? "", info: sticker.info ?? {} }
                : undefined;
            const item = entry ? stickerItem(client, sticker.id, entry) : undefined;
            const emoji = sticker.emoji;
            return {
                id: sticker.id,
                src: sticker.preview?.src ?? item?.src ?? "",
                stillSrc: sticker.preview ? sticker.preview.stillSrc : item?.stillSrc,
                video: (sticker.preview ? sticker.preview.video : item?.video) || undefined,
                label: emoji.length > 0 ? emoji.join(" ") : (item?.label ?? _t("telement|stickers|sticker")),
                emoji,
                status: sticker.status,
                progress: sticker.progress,
                error: sticker.error,
                errorDescription: sticker.errorDescription,
                needsEmoji: sticker.status === "ready" && emoji.length === 0,
            };
        });
        const count = this.stickers.filter((sticker) => sticker.status !== "failed").length;
        const uploading = this.stickers.some((sticker) => sticker.status === "uploading");
        const needsEmoji = stickers.some((sticker) => sticker.needsEmoji);
        const size = packContentSize(this.contentToSave());
        const named = this.name.trim() !== "";
        const icon =
            this.iconPreview ??
            (this.avatarUrl &&
                mediaFromMxc(this.avatarUrl, client).getThumbnailOfSourceHttp(ICON_SIZE, ICON_SIZE, "scale"));
        this.snapshot.merge({
            stickers,
            iconSrc: icon || firstStickerImage(stickers),
            hasOwnIcon: !!this.avatarUrl,
            canAdd: count < MAX_STICKERS_PER_PACK,
            note: this.note(count, size, uploading, needsEmoji),
            // Not while the icon uploads either, as the pack would be saved without it
            canSave:
                named &&
                !uploading &&
                !this.getSnapshot().iconBusy &&
                !needsEmoji &&
                size <= MAX_PACK_CONTENT_BYTES &&
                (this.pack !== undefined || count > 0),
        });
    }

    public setName = (name: string): void => {
        this.name = name;
        this.snapshot.merge({ name });
        this.refresh();
    };

    public changeIcon = (file: File): void => {
        void this.uploadIcon(file, (e) =>
            showStickerToast(e instanceof StickerImageProblem ? problemText(e) : _t("telement|stickers|icon_failed")),
        );
    };

    /** Makes an image the pack's icon, small as icons are, once it is uploaded. */
    private async uploadIcon(file: Blob, onFailure: (error: unknown) => void): Promise<void> {
        this.snapshot.merge({ iconBusy: true });
        this.refresh();
        try {
            const icon = await preparePackIcon(file);
            const { content_uri: url } = await this.props.client.uploadContent(icon, {
                type: icon.type,
                includeFilename: false,
            });
            if (this.isDisposed) return;
            this.avatarUrl = url;
            this.iconPreview = this.objectUrl(icon);
        } catch (e) {
            logger.warn("Failed to change a sticker pack's icon", e);
            if (!this.isDisposed) onFailure(e);
        } finally {
            if (!this.isDisposed) {
                this.snapshot.merge({ iconBusy: false });
                this.refresh();
            }
        }
    }

    public resetIcon = (): void => {
        this.avatarUrl = undefined;
        this.iconPreview = undefined;
        this.refresh();
    };

    public addFiles = (files: File[]): void => {
        const room = MAX_STICKERS_PER_PACK - this.stickers.filter((sticker) => sticker.status !== "failed").length;
        const added = files.slice(0, Math.max(0, room)).map((file): [EditorSticker, File] => [
            {
                id: `new-${this.nextId++}`,
                emoji: [],
                status: "uploading",
                progress: 0,
                preview: this.pickedPreview(file),
                abort: new AbortController(),
            },
            file,
        ]);
        if (added.length === 0) return;
        this.stickers = [...this.stickers, ...added.map(([sticker]) => sticker)];
        this.refresh();
        for (const [sticker, file] of added) this.queueUpload(sticker.id, file, false);
    };

    /** Uploads a sticker once fewer than {@link CONCURRENT_UPLOADS} are under way; it shows as uploading meanwhile. */
    private queueUpload(id: string, file: Blob, imported: boolean): void {
        this.waitingUploads.push(() => this.upload(id, file, imported));
        this.startUploads();
    }

    private startUploads(): void {
        while (this.runningUploads < CONCURRENT_UPLOADS && this.waitingUploads.length > 0) {
            const upload = this.waitingUploads.shift()!;
            this.runningUploads++;
            void upload().finally(() => {
                this.runningUploads--;
                this.startUploads();
            });
        }
    }

    private changeSticker(id: string, change: Partial<EditorSticker>): void {
        if (this.isDisposed) return;
        this.stickers = this.stickers.map((sticker) => (sticker.id === id ? { ...sticker, ...change } : sticker));
        this.refresh();
    }

    /**
     * Shows a sticker as it was made ready, when that changed what shows: an animated image's still, and a video's
     * still, or for an animation the video it was converted to. A file kept as it was picked keeps showing as it did,
     * so that a playing video doesn't load again.
     */
    private showPrepared(id: string, prepared: PreparedStickerImage, picked: Blob): void {
        if (!prepared.still) return;
        const shown = this.stickers.find((sticker) => sticker.id === id)?.preview;
        const preview = {
            src: prepared.file === picked && shown ? shown.src : this.objectUrl(prepared.file),
            stillSrc: this.objectUrl(prepared.still.file),
            video: prepared.file.type.startsWith("video/"),
        };
        this.changeSticker(id, { preview });
    }

    /**
     * Makes an image, a video or an animation a sticker and uploads it, showing its progress. An imported sticker keeps
     * its own size and is tried twice (see `uploadImportedSticker`).
     */
    private async upload(id: string, file: Blob, imported: boolean): Promise<void> {
        const abortController = this.stickers.find((sticker) => sticker.id === id)?.abort;
        // Taken out of the pack while it waited
        if (!abortController || abortController.signal.aborted) return;
        const { client } = this.props;
        const progressHandler = ({ loaded, total }: { loaded: number; total: number }): void =>
            this.changeSticker(id, { progress: total ? loaded / total : 0 });
        const onPrepared = (prepared: PreparedStickerImage): void => this.showPrepared(id, prepared, file);
        try {
            let uploaded: { url: string; info: ImageInfo };
            if (imported) {
                uploaded = await uploadImportedSticker(client, file, { abortController, progressHandler, onPrepared });
            } else {
                const prepared = await prepareStickerImage(file, { signal: abortController.signal });
                abortController.signal.throwIfAborted();
                onPrepared(prepared);
                uploaded = await uploadStickerImage(client, prepared, { abortController, progressHandler });
            }
            this.changeSticker(id, { ...uploaded, status: "ready", progress: undefined, abort: undefined });
        } catch (e) {
            if (abortController.signal.aborted) return;
            logger.warn("Failed to add a sticker", e);
            this.changeSticker(id, { status: "failed", ...problem(e), preview: undefined, abort: undefined });
        }
    }

    public selectSticker = (id: string | undefined): void => {
        this.snapshot.merge({ selectedId: id });
    };

    public addEmoji = (id: string, emoji: string): void => {
        const sticker = this.stickers.find((candidate) => candidate.id === id);
        if (!sticker || sticker.emoji.includes(emoji) || sticker.emoji.length >= MAX_STICKER_EMOJI) return;
        this.changeSticker(id, { emoji: [...sticker.emoji, emoji] });
    };

    public removeEmoji = (id: string, emoji: string): void => {
        const sticker = this.stickers.find((candidate) => candidate.id === id);
        if (!sticker) return;
        this.changeSticker(id, { emoji: sticker.emoji.filter((candidate) => candidate !== emoji) });
    };

    public moveSticker = (id: string, index: number): void => {
        const from = this.stickers.findIndex((sticker) => sticker.id === id);
        if (from < 0 || from === index) return;
        const stickers = [...this.stickers];
        const [moved] = stickers.splice(from, 1);
        stickers.splice(Math.max(0, Math.min(stickers.length, index)), 0, moved);
        this.stickers = stickers;
        this.refresh();
    };

    public removeSticker = (id: string): void => {
        this.stickers.find((sticker) => sticker.id === id)?.abort?.abort();
        this.stickers = this.stickers.filter((sticker) => sticker.id !== id);
        if (this.getSnapshot().selectedId === id) this.snapshot.merge({ selectedId: undefined });
        this.refresh();
    };

    private setBusy(busy: boolean): void {
        this.busy = busy;
        if (!this.isDisposed) this.snapshot.merge({ busy });
    }

    private finish(saved: boolean): void {
        this.finishing = true;
        this.props.onFinished(saved);
    }

    /** Whether the target is one of the user's own pack rooms, rather than a room whose members share the pack. */
    private inOwnPackRoom(): boolean {
        const roomId = this.props.target?.roomId;
        if (roomId === undefined) return true;
        return ImagePackStore.of(this.props.client)
            .getOwnPackRooms()
            .some((room) => room.roomId === roomId);
    }

    public save = (): void => {
        if (this.busy || !this.getSnapshot().canSave) return;
        if (this.pack && !this.hasChanges()) {
            this.finish(true);
            return;
        }
        this.setBusy(true);
        void (async () => {
            try {
                const { target } = this.props;
                const edits = this.edits();
                if (this.pack && target?.stateKey !== undefined) {
                    const result = await this.writer.updatePack(target.roomId, target.stateKey, (content) =>
                        applyPackEdits(content, edits),
                    );
                    this.tellIfPartlySaved(result);
                } else if (this.replaces) {
                    const { roomId, stateKey } = this.replaces;
                    const result = await this.writer.replacePack(roomId, stateKey, {
                        name: edits.name,
                        avatarUrl: edits.avatarUrl,
                        stickers: edits.stickers,
                        meta: this.meta,
                    });
                    if (result.stable && result.unstable) {
                        showStickerToast(_t("telement|stickers|pack_updated", { name: edits.name }));
                    } else {
                        this.tellIfPartlySaved(result);
                    }
                } else {
                    const ownRoom = this.inOwnPackRoom();
                    await this.writer.createPack(
                        { name: edits.name, avatarUrl: edits.avatarUrl, stickers: edits.stickers, meta: this.meta },
                        ownRoom ? undefined : target?.roomId,
                    );
                    if (ownRoom) showStickerToast(_t("telement|stickers|pack_added", { name: edits.name }));
                }
                this.finish(true);
            } catch (e) {
                logger.error("Failed to save a sticker pack", e);
                if (e instanceof PackTooLargeError) showStickerToast(_t("telement|stickers|editor_too_large"));
                else if (e instanceof PackPermissionError) showStickerToast(_t("telement|stickers|pack_not_allowed"));
                else showStickerToast(_t("telement|stickers|pack_save_failed"));
            } finally {
                this.setBusy(false);
            }
        })();
    };

    /** Says when only one of a pack's two copies could be written, which some apps then don't see. */
    private tellIfPartlySaved(result: PackWriteResult): void {
        if (!result.stable || !result.unstable) showStickerToast(_t("telement|stickers|pack_saved_partly"));
    }

    public deletePack = (): void => {
        const { pack } = this;
        const { target, client } = this.props;
        if (!pack || target?.stateKey === undefined || this.busy) return;
        const name = pack.name ?? "";
        const roomPack = !this.inOwnPackRoom();
        void confirmPackDeletion(name, pack.stickers.length, roomPack).then(async (confirmed) => {
            if (!confirmed) return;
            this.setBusy(true);
            try {
                await ImagePackWriter.of(client).deletePack(target.roomId, target.stateKey!);
                showStickerToast(
                    roomPack
                        ? _t("telement|stickers|room_pack_deleted", { name })
                        : _t("telement|stickers|pack_removed", { name }),
                );
                this.finish(false);
            } catch (e) {
                logger.error("Failed to delete a sticker pack", e);
                showStickerToast(_t("telement|stickers|pack_remove_failed"));
            } finally {
                this.setBusy(false);
            }
        });
    };

    /**
     * Whether the editor may close: at once when nothing changed, else once the user agrees to lose the changes.
     */
    public confirmClose = async (): Promise<boolean> => {
        if (this.finishing || !this.hasChanges()) return true;
        const title = _t("telement|stickers|discard_title");
        const { finished } = Modal.createDialog(QuestionDialog, {
            title,
            // Named by its own title, not by that of the Settings dialog the editor often opens over
            ariaLabel: title,
            description: _t("telement|stickers|discard_description"),
            button: _t("telement|stickers|discard"),
            danger: true,
        });
        const [discard] = await finished;
        return !!discard;
    };

    /** Closes the editor, from its × or Escape, asking first when there are changes. */
    public close = (): void => {
        void this.confirmClose().then((close) => {
            if (close) this.finish(false);
        });
    };
}
