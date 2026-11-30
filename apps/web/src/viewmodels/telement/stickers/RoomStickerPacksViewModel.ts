/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    BaseViewModel,
    type StickerPackListItem,
    type StickerPackListViewModel,
    type StickerPackListViewSnapshot,
} from "@element-hq/web-shared-components";
import { type MatrixClient, type Room, RoomStateEvent } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { _t } from "../../../languageHandler";
import {
    addStickerPack,
    canEditPacks,
    type ImagePack,
    ImagePackStore,
    ImagePackStoreEvent,
    PackTooLargeError,
    removeStickerPack,
    showStickerToast,
    StickerPackStatus,
} from "../../../telement/stickers";
import { openPackEditor } from "../../../telement/stickers/openPackEditor";
import { openStickerPackSheet } from "../../../telement/stickers/StickerPackSheet";
import { packIcon } from "./stickerItem";

export interface RoomStickerPacksViewModelProps {
    client: MatrixClient;
    room: Room;
}

/**
 * Whether the user may change a room's packs: send its pack events under either name, which both need `state_default`
 * (Moderator) unless the power levels name them.
 */
export function mayEditRoomPacks(room: Room, userId: string): boolean {
    const { stable, unstable } = canEditPacks(room, userId);
    return stable || unstable;
}

/**
 * View model of a room's packs in its settings (room settings › Stickers): the packs the room holds, which its
 * members see in their Stickers tab while they are in it. Whoever may change the room's packs gets "Create a pack for
 * this room" and Edit on each pack, which open the pack editor; the others get Add to my stickers, a copy in their own
 * packs, or Remove once they have it. Clicking a pack opens its preview.
 */
export class RoomStickerPacksViewModel
    extends BaseViewModel<StickerPackListViewSnapshot, RoomStickerPacksViewModelProps>
    implements StickerPackListViewModel
{
    private readonly store: ImagePackStore;
    private packs = new Map<string, { pack: ImagePack; status: StickerPackStatus }>();
    private canEdit = false;

    public constructor(props: RoomStickerPacksViewModelProps) {
        super(props, { packs: [] });
        this.store = ImagePackStore.of(props.client);
        this.update();
        this.disposables.trackListener(this.store, ImagePackStoreEvent.Update, this.update);
        // Power levels and memberships change who may change the packs
        this.disposables.trackListener(props.room.currentState, RoomStateEvent.Update, this.update);
    }

    private item(pack: ImagePack, status: StickerPackStatus): StickerPackListItem {
        const icon = packIcon(this.props.client, pack);
        let action: StickerPackListItem["action"];
        if (this.canEdit) action = { kind: "edit", label: _t("action|edit") };
        else if (status === StickerPackStatus.Available) {
            action = { kind: "add", label: _t("telement|stickers|add_to_my_stickers") };
        } else if (status === StickerPackStatus.Added || status === StickerPackStatus.Enabled) {
            action = { kind: "remove", label: _t("action|remove") };
        }
        return {
            id: pack.key,
            name: pack.name ?? "",
            description: _t("telement|stickers|sticker_count", { count: pack.stickers.length }),
            iconSrc: icon.src,
            iconRound: icon.round,
            openable: pack.stickers.length > 0,
            movable: false,
            action,
        };
    }

    private update = (): void => {
        const { client, room } = this.props;
        this.canEdit = mayEditRoomPacks(room, client.getSafeUserId());
        // Members see packs with stickers; whoever may change them, the empty ones too, to fill them
        const packs = this.store
            .getRoomPacks(room.roomId)
            .filter((pack) => this.canEdit || pack.stickers.length > 0)
            .map((pack) => ({ pack, status: this.store.getPackStatus(pack) }));
        this.packs = new Map(packs.map((entry) => [entry.pack.key, entry]));
        this.snapshot.merge({
            createLabel: this.canEdit ? _t("telement|stickers|create_room_pack") : undefined,
            packs: packs.map(({ pack, status }) => this.item(pack, status)),
            emptyText: _t("telement|stickers|room_packs_empty"),
        });
    };

    public createPack = (): void => {
        if (!this.canEdit) return;
        openPackEditor(this.props.client, { roomId: this.props.room.roomId });
    };

    public openPack = (id: string): void => {
        const entry = this.packs.get(id);
        if (!entry || entry.pack.stickers.length === 0) return;
        openStickerPackSheet({ client: this.props.client, target: { pack: entry.pack } });
    };

    public movePack = (): void => {};

    public runAction = (id: string): void => {
        const entry = this.packs.get(id);
        if (!entry || this.getSnapshot().busyId !== undefined) return;
        const { pack, status } = entry;
        const { client, room } = this.props;
        if (this.canEdit) {
            if (pack.stateKey !== undefined) openPackEditor(client, { roomId: room.roomId, stateKey: pack.stateKey });
            return;
        }
        const name = pack.name ?? "";
        const adding = status === StickerPackStatus.Available;
        this.snapshot.merge({ busyId: id });
        const work = adding ? addStickerPack(client, pack) : removeStickerPack(client, pack);
        work.then(
            () =>
                showStickerToast(
                    adding
                        ? _t("telement|stickers|pack_added", { name })
                        : _t("telement|stickers|pack_removed", { name }),
                ),
            (e) => {
                logger.error("Failed to change the sticker packs", e);
                if (!adding) showStickerToast(_t("telement|stickers|pack_remove_failed"));
                else if (e instanceof PackTooLargeError) showStickerToast(_t("telement|stickers|pack_too_large"));
                else showStickerToast(_t("telement|stickers|pack_add_failed"));
            },
        ).finally(() => {
            if (!this.isDisposed) this.snapshot.merge({ busyId: undefined });
        });
    };
}
