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
import type { MatrixClient, MatrixEvent, Room } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { _t } from "../../../languageHandler";
import Modal from "../../../Modal";
import QuestionDialog from "../../../components/views/dialogs/QuestionDialog";
import { type TimelineRenderingType } from "../../../contexts/RoomContext";
import {
    addStickerPack,
    type ImagePack,
    ImagePackSource,
    ImagePackStore,
    ImagePackStoreEvent,
    isFavoriteSticker,
    moveLegacyPack,
    openPackEditor,
    PackTooLargeError,
    readStickerEmoji,
    removeStickerPack,
    sendSticker,
    showStickerToast,
    stickerAnimation,
    type StickerEntry,
    stickerEntry,
    type StickerPackLookup,
    StickerPackStatus,
    toggleFavoriteSticker,
    watchStickerAnimation,
} from "../../../telement/stickers";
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
 * What the sheet shows: a pack, or a sticker and what was found of its pack.
 */
export type StickerSheetTarget =
    | { pack: ImagePack }
    | {
          sticker: StickerEntry;
          lookup: StickerPackLookup;
          /** Who sent the sticker, to say who could add its pack. */
          sender?: { userId: string; name: string };
      };

export interface StickerPackSheetViewModelProps {
    client: MatrixClient;
    target: StickerSheetTarget;
    /** Where clicking a sticker sends it; without it, stickers can't be sent from the sheet. */
    sendTo?: StickerSheetSendTarget;
    /** Closes the sheet. */
    onFinished: () => void;
}

/** A pack is followed by where it is, so that the sheet shows it as it changes. */
interface PackWhereabouts {
    legacy: boolean;
    roomId?: string;
    stateKey?: string;
}

function locationOf(pack: ImagePack): PackWhereabouts {
    return { legacy: pack.source === ImagePackSource.Legacy, roomId: pack.roomId, stateKey: pack.stateKey };
}

/**
 * View model of a sticker pack's preview sheet, opened from a sticker in a chat or in the Stickers tab. It shows the
 * pack the sticker came from when Telement can read it, with what the user can do with it as its status says (add a
 * copy, remove it, delete a pack they made, move the legacy pack), and else the sticker alone with why. It follows the
 * pack's changes, and sends a sticker clicked to the chat it was opened from.
 */
export class StickerPackSheetViewModel
    extends BaseViewModel<StickerPackSheetViewSnapshot, StickerPackSheetViewModelProps>
    implements StickerPackSheetViewModelInterface
{
    private readonly store: ImagePackStore;
    private readonly location?: PackWhereabouts;
    private pack?: ImagePack;
    private busy = false;

    public constructor(props: StickerPackSheetViewModelProps) {
        super(props, {
            title: "",
            stickers: [],
            canEdit: false,
            canDelete: false,
            canSend: !!props.sendTo,
            busy: false,
            animation: stickerAnimation(),
        });
        this.store = ImagePackStore.of(props.client);
        const { target } = props;
        const pack = "pack" in target ? target.pack : target.lookup.kind === "pack" ? target.lookup.pack : undefined;
        this.location = pack && locationOf(pack);
        this.pack = pack;
        this.update();

        this.disposables.trackListener(this.store, ImagePackStoreEvent.Update, this.update);
        this.disposables.track(watchStickerAnimation(() => this.snapshot.merge({ animation: stickerAnimation() })));
    }

    private currentPack(): ImagePack | undefined {
        const location = this.location;
        if (!location) return undefined;
        if (location.legacy) return this.store.getLegacyPack();
        if (location.roomId === undefined || location.stateKey === undefined) return undefined;
        return this.store.getPack(location.roomId, location.stateKey);
    }

    private update = (): void => {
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
        this.snapshot.merge({
            title: name,
            stickers: pack.stickers.map((image) => stickerItem(client, image.shortcode, stickerEntry(image, pack))),
            single: undefined,
            action,
            note,
            canEdit: status === StickerPackStatus.Created && openPackEditor !== undefined,
            canDelete: status === StickerPackStatus.Created,
            busy: this.busy,
        });
    }

    private showSticker(): void {
        const { client, target } = this.props;
        if ("pack" in target) return;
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
            action: undefined,
            note: undefined,
            canEdit: false,
            canDelete: false,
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

    /** Does the main button's work once at a time, then says how it went and closes the sheet. */
    private async act(work: () => Promise<unknown>, done: string, failed: (e: unknown) => string): Promise<void> {
        if (this.busy) return;
        this.busy = true;
        this.snapshot.merge({ busy: true });
        try {
            await work();
            showStickerToast(done);
            this.close();
        } catch (e) {
            logger.error("Failed to change the sticker packs", e);
            showStickerToast(failed(e));
        } finally {
            this.busy = false;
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
                    () => moveLegacyPack(client, pack, _t("telement|stickers|legacy_pack_copy_name")),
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
        openPackEditor?.({ roomId: pack.roomId, stateKey: pack.stateKey });
    };

    /** Deletes a pack the user made, once they confirm, as it can't be undone. */
    public deletePack = (): void => {
        const pack = this.pack;
        if (!pack || !this.getSnapshot().canDelete) return;
        const name = pack.name ?? "";
        const { finished } = Modal.createDialog(QuestionDialog, {
            title: _t("telement|stickers|delete_pack_title", { name }),
            description: _t("telement|stickers|delete_pack_description"),
            button: _t("action|delete"),
            danger: true,
        });
        void finished.then(([confirmed]) => {
            if (!confirmed) return;
            void this.act(
                () => removeStickerPack(this.props.client, pack),
                _t("telement|stickers|pack_removed", { name }),
                () => _t("telement|stickers|pack_remove_failed"),
            );
        });
    };

    public toggleFavorite = (): void => {
        const { target, client } = this.props;
        if (!("sticker" in target)) return;
        void toggleFavoriteSticker(client, target.sticker);
    };
}
