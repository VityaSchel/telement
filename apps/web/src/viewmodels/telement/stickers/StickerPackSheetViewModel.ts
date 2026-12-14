/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    BaseViewModel,
    type StickerPackSheetViewModel as StickerPackSheetViewModelInterface,
    type StickerPackSheetViewSnapshot,
} from "@element-hq/web-shared-components";
import { copyPlainTextToClipboard } from "@element-hq/element-web-shared-utils";
import type { MatrixClient, MatrixEvent, Room } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { _t } from "../../../languageHandler";
import { type TimelineRenderingType } from "../../../contexts/RoomContext";
import {
    addStickerPack,
    moveLegacyPack,
    removeStickerPack,
    sharePack,
    stopSharingPack,
} from "../../../telement/stickers/stickerPackActions";
import { confirmPackDeletion } from "../../../telement/stickers/confirmPackDeletion";
import { confirmPackSharing } from "../../../telement/stickers/confirmPackSharing";
import {
    type ImagePack,
    ImagePackSource,
    ImagePackStore,
    ImagePackStoreEvent,
    type StickerPackLookup,
    StickerPackStatus,
} from "../../../telement/stickers/ImagePackStore";
import { isFavoriteSticker, type StickerEntry, stickerEntry } from "../../../telement/stickers/stickerCollections";
import { loadPackSnapshot } from "../../../telement/stickers/packSnapshot";
import { type PackLink } from "../../../telement/stickers/packLink";
import { PackTooLargeError } from "../../../telement/stickers/ImagePackWriter";
import { readStickerEmoji } from "../../../telement/stickers/stickerEmoji";
import { sendSticker } from "../../../telement/stickers/sendSticker";
import { toggleFavoriteSticker } from "../../../telement/stickers/toggleFavoriteSticker";
import { showShortToast } from "../../../telement/toast/showShortToast";
import { animationMode, watchAnimationMode } from "../../../telement/media/animationMode";
import { openPackEditor } from "../../../telement/stickers/openPackEditor";
import { stickerItem } from "./stickerItem";

/**
 * Where a sticker clicked in the sheet goes: the chat the sheet was opened from, as the composer would send it.
 */
export interface StickerSheetSendTarget {
    room: Room;
    threadId?: string | null;
    replyToEvent?: MatrixEvent;
    context?: TimelineRenderingType;
}

/**
 * What the sheet shows: a pack, a sticker and what was found of its pack, or the pack a link names.
 */
export type StickerSheetTarget =
    | { pack: ImagePack }
    | {
          sticker: StickerEntry;
          lookup: StickerPackLookup;
          /** Who sent the sticker, to say who could add its pack. */
          sender?: { userId: string; name: string };
      }
    | { link: PackLink };

export interface StickerPackSheetViewModelProps {
    client: MatrixClient;
    target: StickerSheetTarget;
    /** Where clicking a sticker sends it; without it, stickers can't be sent from the sheet. */
    sendTo?: StickerSheetSendTarget;
    /** Closes the sheet. */
    onFinished: () => void;
}

/** Where the sheet's pack is, to follow its changes. */
interface SheetPackLocation {
    legacy: boolean;
    roomId?: string;
    stateKey?: string;
}

function locationOf(pack: ImagePack): SheetPackLocation {
    return { legacy: pack.source === ImagePackSource.Legacy, roomId: pack.roomId, stateKey: pack.stateKey };
}

/**
 * View model of a sticker pack's preview sheet: a pack, read directly or from a shared pack's snapshot, with what its
 * status lets the user do, else a sticker alone with why its pack can't be shown. It follows the pack's changes and
 * sends a clicked sticker to the chat it was opened from.
 */
export class StickerPackSheetViewModel
    extends BaseViewModel<StickerPackSheetViewSnapshot, StickerPackSheetViewModelProps>
    implements StickerPackSheetViewModelInterface
{
    private readonly store: ImagePackStore;
    private location?: SheetPackLocation;
    private pack?: ImagePack;
    /** Whether the pack's snapshot is being loaded, or failed to load. */
    private snapshotState?: "loading" | "failed";

    public constructor(props: StickerPackSheetViewModelProps) {
        super(props, {
            title: "",
            stickers: [],
            canEdit: false,
            canDelete: false,
            canShare: false,
            canCopyLink: false,
            canStopSharing: false,
            canSend: !!props.sendTo,
            busy: false,
            animation: animationMode("Stickers.loopAnimated"),
        });
        this.store = ImagePackStore.of(props.client);
        const { target } = props;
        let pack: ImagePack | undefined;
        if ("pack" in target) pack = target.pack;
        else if ("lookup" in target && target.lookup.kind === "pack") pack = target.lookup.pack;
        this.showPackFound(pack);
        this.loadSnapshot();

        this.disposables.trackListener(this.store, ImagePackStoreEvent.Update, this.update);
        this.disposables.track(
            watchAnimationMode("Stickers.loopAnimated", () =>
                this.snapshot.merge({ animation: animationMode("Stickers.loopAnimated") }),
            ),
        );
    }

    private currentPack(): ImagePack | undefined {
        const location = this.location;
        if (!location) return undefined;
        if (location.legacy) return this.store.getLegacyPack();
        if (location.roomId === undefined || location.stateKey === undefined) return undefined;
        return this.store.getPack(location.roomId, location.stateKey);
    }

    private showPackFound(pack: ImagePack | undefined): void {
        this.location = pack && locationOf(pack);
        this.pack = pack;
        this.update();
    }

    /** The snapshot a sticker or link names, for a pack in a room the user isn't in. */
    private snapshotToLoad(): { url: string; roomId: string; stateKey?: string } | undefined {
        const { target } = this.props;
        if ("link" in target) return { url: target.link.snapshot, roomId: target.link.roomId };
        if ("lookup" in target && target.lookup.kind === "unreadable" && target.lookup.snapshot) {
            return { url: target.lookup.snapshot, roomId: target.lookup.roomId, stateKey: target.lookup.stateKey };
        }
        return undefined;
    }

    /**
     * Shows a shared pack from its snapshot, through the user's server, so that no one sees them join the pack's room.
     * The pack itself shows instead when the user is in its room, as the sharer is.
     */
    private loadSnapshot(): void {
        const wanted = this.snapshotToLoad();
        if (!wanted) return;
        this.snapshotState = "loading";
        this.update();
        loadPackSnapshot(this.props.client, wanted.url, wanted)
            .then((snapshot) => {
                if (this.isDisposed) return;
                const pack =
                    this.store.getPack(snapshot.roomId, snapshot.stateKey) ??
                    this.store.packFromSnapshot(snapshot, wanted.url);
                this.snapshotState = pack ? undefined : "failed";
                this.showPackFound(pack);
            })
            .catch((e) => {
                logger.warn("Failed to load a shared sticker pack's snapshot", e);
                if (this.isDisposed) return;
                this.snapshotState = "failed";
                this.update();
            });
    }

    private update = (): void => {
        if (this.snapshotState === "loading") {
            this.snapshot.merge({ title: _t("telement|stickers|sticker_pack"), loading: true });
            return;
        }
        if (this.location) {
            // A pack that went, deleted here or elsewhere, keeps showing as it was until the sheet closes
            this.pack = this.currentPack() ?? this.pack;
            if (this.pack) {
                this.showPack(this.pack);
                return;
            }
        }
        this.showSticker();
    };

    private showPack(pack: ImagePack): void {
        const { client } = this.props;
        const status = this.store.getPackStatus(pack);
        const count = pack.stickers.length;
        const name = pack.name ?? _t("telement|stickers|legacy_pack_title");
        let action: StickerPackSheetViewSnapshot["action"];
        let note: string | undefined;
        switch (status) {
            case StickerPackStatus.Available: {
                action = { kind: "add", label: _t("telement|stickers|add_pack", { count }) };
                const roomName = pack.roomId && client.getRoom(pack.roomId)?.name;
                if (roomName) note = _t("telement|stickers|copy_note", { room: roomName });
                else if (pack.source === ImagePackSource.Snapshot) note = _t("telement|stickers|copy_note_shared");
                break;
            }
            case StickerPackStatus.Copy:
            case StickerPackStatus.Added:
            case StickerPackStatus.Enabled:
                action = { kind: "remove", label: _t("telement|stickers|remove_pack", { count }) };
                break;
            case StickerPackStatus.Legacy:
                action = { kind: "move", label: _t("telement|stickers|move_legacy_pack") };
                break;
        }
        // A pack just shared moved to a room of its own, which the sheet shows once it arrives
        const moving = !!this.location?.roomId && pack.roomId !== this.location.roomId;
        const created = status === StickerPackStatus.Created && !moving;
        const shared = this.store.isPackShared(pack);
        this.snapshot.merge({
            title: name,
            stickers: pack.stickers.map((image) => stickerItem(client, image.shortcode, stickerEntry(image, pack))),
            single: undefined,
            action,
            note,
            canEdit: created,
            canDelete: created,
            canShare: created && !shared,
            canCopyLink: this.store.getPackLink(pack) !== undefined,
            canStopSharing: created && shared,
            loading: false,
        });
    }

    private showSticker(): void {
        const { client, target } = this.props;
        if ("pack" in target) return;
        const noPack = {
            action: undefined,
            note: undefined,
            canEdit: false,
            canDelete: false,
            canShare: false,
            canCopyLink: false,
            canStopSharing: false,
            loading: false,
        };
        if ("link" in target) {
            this.snapshot.merge({
                title: _t("telement|stickers|sticker_pack"),
                stickers: [],
                single: { emoji: "", explanation: _t("telement|stickers|pack_link_failed") },
                ...noPack,
            });
            return;
        }
        const { sticker, lookup, sender } = target;
        let explanation: string;
        if (lookup.kind === "unreadable") explanation = _t("telement|stickers|pack_in_other_room");
        else if (lookup.kind === "link") explanation = _t("telement|stickers|pack_elsewhere");
        else if (sender && sender.userId !== client.getUserId()) {
            explanation = _t("telement|stickers|pack_not_shared_by", { name: sender.name });
        } else explanation = _t("telement|stickers|pack_not_shared");

        this.snapshot.merge({
            title: _t("telement|stickers|sticker"),
            stickers: [stickerItem(client, sticker.url, sticker)],
            single: {
                emoji: readStickerEmoji({ body: sticker.body, info: sticker.info })[0] ?? "",
                explanation,
                favorite: isFavoriteSticker(client, sticker.url),
                link: lookup.kind === "link" ? lookup.url : undefined,
            },
            ...noPack,
        });
    }

    private entry(stickerId: string): StickerEntry | undefined {
        const { target } = this.props;
        if (this.pack) {
            const image = this.pack.stickers.find((candidate) => candidate.shortcode === stickerId);
            return image && stickerEntry(image, this.pack);
        }
        return "sticker" in target && target.sticker.url === stickerId ? target.sticker : undefined;
    }

    public close = (): void => {
        this.props.onFinished();
    };

    public send = (stickerId: string): void => {
        const entry = this.entry(stickerId);
        const sendTo = this.props.sendTo;
        if (!entry || !sendTo) return;
        sendSticker(sendTo.room, entry, {
            threadId: sendTo.threadId,
            replyTo: sendTo.replyToEvent,
            context: sendTo.context,
        }).catch((e) => logger.error("Failed to send a sticker", e));
        this.close();
    };

    /**
     * Does the main button's work, or a menu item's, once at a time, then says how it went and closes the sheet, unless
     * asked to stay open on the pack.
     */
    private async act(
        work: () => Promise<unknown>,
        done: string,
        failed: (e: unknown) => string,
        { close = true } = {},
    ): Promise<void> {
        if (this.getSnapshot().busy) return;
        this.snapshot.merge({ busy: true });
        try {
            await work();
            showShortToast(done);
            if (close) this.close();
        } catch (e) {
            logger.error("Failed to change the sticker packs", e);
            showShortToast(failed(e));
        } finally {
            if (!this.isDisposed) this.snapshot.merge({ busy: false });
        }
    }

    public runAction = (): void => {
        const pack = this.pack;
        const action = this.getSnapshot().action;
        if (!pack || !action) return;
        const { client } = this.props;
        const name = pack.name ?? _t("telement|stickers|legacy_pack_title");
        switch (action.kind) {
            case "add":
                void this.act(
                    () => addStickerPack(client, pack),
                    _t("telement|stickers|pack_added", { name }),
                    (e) =>
                        e instanceof PackTooLargeError
                            ? _t("telement|stickers|pack_too_large")
                            : _t("telement|stickers|pack_add_failed"),
                );
                break;
            case "remove":
                void this.act(
                    () => removeStickerPack(client, pack),
                    _t("telement|stickers|pack_removed", { name }),
                    () => _t("telement|stickers|pack_remove_failed"),
                );
                break;
            case "move":
                void this.act(
                    () => moveLegacyPack(client, pack),
                    _t("telement|stickers|legacy_pack_moved"),
                    () => _t("telement|stickers|legacy_pack_move_failed"),
                );
                break;
        }
    };

    public editPack = (): void => {
        const pack = this.pack;
        if (!pack?.roomId || pack.stateKey === undefined || !this.getSnapshot().canEdit) return;
        this.close();
        openPackEditor(this.props.client, { roomId: pack.roomId, stateKey: pack.stateKey });
    };

    /** Deletes a pack the user made, once they confirm, as it can't be undone. */
    public deletePack = (): void => {
        const pack = this.pack;
        if (!pack || !this.getSnapshot().canDelete) return;
        const name = pack.name ?? "";
        void confirmPackDeletion(name, pack.stickers.length).then((confirmed) => {
            if (!confirmed) return;
            void this.act(
                () => removeStickerPack(this.props.client, pack),
                _t("telement|stickers|pack_removed", { name }),
                () => _t("telement|stickers|pack_remove_failed"),
            );
        });
    };

    /**
     * Shares a pack the user made once they confirm, as it makes the pack and their Matrix ID public. The sheet stays
     * open on the pack, which moved to a room of its own, so that its link can be copied.
     */
    public sharePack = (): void => {
        const pack = this.pack;
        const { client } = this.props;
        if (!pack || !this.getSnapshot().canShare) return;
        const name = pack.name ?? "";
        void confirmPackSharing(name, client.getSafeUserId()).then((confirmed) => {
            if (!confirmed) return;
            void this.act(
                async () => {
                    const location = await sharePack(client, pack);
                    this.location = { legacy: false, ...location };
                    this.update();
                },
                _t("telement|stickers|pack_shared", { name }),
                () => _t("telement|stickers|pack_share_failed"),
                { close: false },
            );
        });
    };

    public copyLink = (): void => {
        const link = this.pack && this.store.getPackLink(this.pack);
        if (!link) return;
        void copyPlainTextToClipboard(link).then((copied) => {
            if (copied) showShortToast(_t("share|link_copied"));
        });
    };

    /** Stops sharing a pack the user shared. It can be shared again, so it doesn't ask first. */
    public stopSharing = (): void => {
        const pack = this.pack;
        if (!pack || !this.getSnapshot().canStopSharing) return;
        const name = pack.name ?? "";
        void this.act(
            () => stopSharingPack(this.props.client, pack),
            _t("telement|stickers|pack_unshared", { name }),
            () => _t("telement|stickers|pack_unshare_failed"),
            { close: false },
        );
    };

    public toggleFavorite = (): void => {
        const { target, client } = this.props;
        if (!("sticker" in target)) return;
        void toggleFavoriteSticker(client, target.sticker);
    };
}
