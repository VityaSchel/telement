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
import type { MatrixClient } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import { isEqual } from "lodash";

import { _t } from "../../../languageHandler";
import SettingsStore from "../../../settings/SettingsStore";
import { confirmPackDeletion } from "../../../telement/stickers/confirmPackDeletion";
import {
    type EnabledPack,
    type ImagePack,
    imagePackKey,
    ImagePackStore,
    ImagePackStoreEvent,
    StickerPackStatus,
} from "../../../telement/stickers/ImagePackStore";
import { ImagePackWriter } from "../../../telement/stickers/ImagePackWriter";
import { moveLegacyPack, removeStickerPack } from "../../../telement/stickers/stickerPackActions";
import { showShortToast } from "../../../telement/toast/showShortToast";
import { importStickerZip, STICKER_ZIP_BOT } from "../../../telement/stickers/importStickerZip";
import { openPackEditor } from "../../../telement/stickers/openPackEditor";
import { openTelegramImportDialog } from "../../../telement/telegram-import/TelegramImportDialog";
import PlatformPeg from "../../../PlatformPeg";
import { openStickerPackSheet } from "../../../telement/stickers/StickerPackSheet";
import { packIcon } from "./stickerItem";

/** The ID of the legacy personal pack's row. */
const LEGACY_ID = "legacy";

export interface StickerPacksSettingsViewModelProps {
    client: MatrixClient;
}

/** A row of the list, with what it stands for. */
type Row =
    | { kind: "pack"; pack: ImagePack; status: StickerPackStatus; item: StickerPackListItem }
    | { kind: "unreadable"; ref: EnabledPack; item: StickerPackListItem }
    | { kind: "legacy"; pack: ImagePack; item: StickerPackListItem };

/**
 * View model of Settings › Stickers' pack list: "Create a pack", "Import from your Telegram account" in the desktop app
 * that can sign in to Telegram, "Import a zip from @bot", then the packs the Stickers tab offers from the
 * user's packs, in its order (the packs they made, their copies and the packs other clients enabled, then the legacy
 * personal pack until it is moved). Packs the user made open in the editor and are deleted after asking; the others
 * open in the pack preview and are removed with a toast. Moving a pack writes the order of every enabled pack
 * (MSC4377), and the list keeps the new order until the account data catches up.
 */
export class StickerPacksSettingsViewModel
    extends BaseViewModel<StickerPackListViewSnapshot, StickerPacksSettingsViewModelProps>
    implements StickerPackListViewModel
{
    private readonly store: ImagePackStore;
    private rows = new Map<string, Row>();
    /** The enabled packs' order just written, shown until the account data says the same. */
    private pendingOrder?: string[];

    public constructor(props: StickerPacksSettingsViewModelProps) {
        super(props, { createLabel: _t("telement|stickers|create_pack"), importBot: STICKER_ZIP_BOT, packs: [] });
        this.store = ImagePackStore.of(props.client);
        this.update();
        this.disposables.trackListener(this.store, ImagePackStoreEvent.Update, this.update);
        void this.offerAccountImport();
    }

    /** Shows Import from your Telegram account where the desktop app can sign in to Telegram. */
    private async offerAccountImport(): Promise<void> {
        const availability = await PlatformPeg.get()?.telegramImportAvailability();
        if (!this.isDisposed && availability === "available") this.snapshot.merge({ accountImport: true });
    }

    private description(pack: ImagePack, from?: string): string {
        const count = pack.stickers.length;
        return from
            ? _t("telement|stickers|pack_description_from", { count, name: from })
            : _t("telement|stickers|sticker_count", { count });
    }

    private packRow(pack: ImagePack, status: StickerPackStatus): Row {
        const { client } = this.props;
        const icon = packIcon(client, pack);
        const created = status === StickerPackStatus.Created;
        // A copy names the room it came from; a pack another client enabled, the room it is in
        const fromRoomId = pack.copiedFrom?.roomId ?? (created ? undefined : pack.roomId);
        const from = fromRoomId ? client.getRoom(fromRoomId)?.name : undefined;
        return {
            kind: "pack",
            pack,
            status,
            item: {
                id: pack.key,
                name: pack.name ?? "",
                description: this.description(pack, from),
                iconSrc: icon.src,
                iconRound: icon.round,
                openable: true,
                movable: true,
                action: created
                    ? { kind: "delete", label: _t("action|delete") }
                    : { kind: "remove", label: _t("action|remove") },
            },
        };
    }

    private unreadableRow(ref: EnabledPack): Row {
        return {
            kind: "unreadable",
            ref,
            item: {
                id: imagePackKey(ref.roomId, ref.stateKey),
                name: this.props.client.getRoom(ref.roomId)?.name ?? _t("telement|stickers|unavailable_pack"),
                description: _t("telement|stickers|pack_in_other_room"),
                openable: false,
                movable: true,
                action: { kind: "remove", label: _t("action|remove") },
            },
        };
    }

    private legacyRow(pack: ImagePack): Row {
        const icon = packIcon(this.props.client, pack);
        return {
            kind: "legacy",
            pack,
            item: {
                id: LEGACY_ID,
                name: pack.name ?? _t("telement|stickers|legacy_pack_title"),
                description: this.description(pack),
                iconSrc: icon.src,
                openable: true,
                movable: false,
                action: { kind: "move", label: _t("telement|stickers|move_legacy_pack") },
            },
        };
    }

    private update = (): void => {
        const rows: Row[] = [];
        for (const ref of this.store.getEnabledPacks()) {
            if (!ref.pack) {
                rows.push(this.unreadableRow(ref));
                continue;
            }
            const status = this.store.getPackStatus(ref.pack);
            // As in the Stickers tab: a pack the user has a copy of shows as the copy, and empty packs not at all
            if (status === StickerPackStatus.Added || ref.pack.stickers.length === 0) continue;
            rows.push(this.packRow(ref.pack, status));
        }

        if (this.pendingOrder) {
            const order = this.pendingOrder;
            // Packs added or removed meanwhile aren't in both lists, so only the packs both hold have to agree
            const shown = rows.map((row) => row.item.id);
            if (
                isEqual(
                    shown.filter((id) => order.includes(id)),
                    order.filter((id) => shown.includes(id)),
                )
            )
                this.pendingOrder = undefined;
            else rows.sort((a, b) => order.indexOf(a.item.id) - order.indexOf(b.item.id));
        }

        const legacy = this.store.getLegacyPack();
        if (legacy && !SettingsStore.getValue("Stickers.legacyPackMoved")) rows.push(this.legacyRow(legacy));

        this.rows = new Map(rows.map((row) => [row.item.id, row]));
        this.snapshot.merge({ packs: rows.map((row) => row.item) });
    };

    public createPack = (): void => {
        openPackEditor(this.props.client);
    };

    public importZip = (file: File): void => {
        void importStickerZip(this.props.client, file);
    };

    public importFromAccount = (): void => {
        openTelegramImportDialog(this.props.client);
    };

    public openPack = (id: string): void => {
        const row = this.rows.get(id);
        if (!row || row.kind === "unreadable") return;
        const { client } = this.props;
        const { pack } = row;
        if (
            row.kind === "pack" &&
            row.status === StickerPackStatus.Created &&
            pack.roomId &&
            pack.stateKey !== undefined
        ) {
            openPackEditor(client, { roomId: pack.roomId, stateKey: pack.stateKey });
        } else {
            openStickerPackSheet({ client, target: { pack } });
        }
    };

    public movePack = (id: string, index: number): void => {
        const movable = this.getSnapshot().packs.filter((pack) => pack.movable);
        const from = movable.findIndex((pack) => pack.id === id);
        if (from < 0 || from === index) return;
        const order = movable.map((pack) => pack.id);
        order.splice(index, 0, ...order.splice(from, 1));

        this.pendingOrder = order;
        this.update();
        const locations = order.flatMap((key) => {
            const row = this.rows.get(key);
            const where = row?.kind === "unreadable" ? row.ref : row?.kind === "pack" ? row.pack : undefined;
            return where?.roomId && where.stateKey !== undefined
                ? [{ roomId: where.roomId, stateKey: where.stateKey }]
                : [];
        });
        ImagePackWriter.of(this.props.client)
            .reorderEnabledPacks(locations)
            .catch((e) => {
                logger.error("Failed to reorder the sticker packs", e);
                this.pendingOrder = undefined;
                if (!this.isDisposed) this.update();
                showShortToast(_t("telement|stickers|pack_move_failed"));
            });
    };

    /** Does a pack's action once at a time, then says how it went. */
    private async act(id: string, work: () => Promise<unknown>, done: string, failed: string): Promise<void> {
        if (this.getSnapshot().busyId !== undefined) return;
        this.snapshot.merge({ busyId: id });
        try {
            await work();
            showShortToast(done);
        } catch (e) {
            logger.error("Failed to change the sticker packs", e);
            showShortToast(failed);
        } finally {
            if (!this.isDisposed) this.snapshot.merge({ busyId: undefined });
        }
    }

    public runAction = (id: string): void => {
        const row = this.rows.get(id);
        if (!row) return;
        const { client } = this.props;
        const removeFailed = _t("telement|stickers|pack_remove_failed");
        if (row.kind === "unreadable") {
            const { roomId, stateKey } = row.ref;
            void this.act(
                id,
                () => ImagePackWriter.of(client).disablePack(roomId, stateKey),
                _t("telement|stickers|pack_removed", { name: row.item.name }),
                removeFailed,
            );
            return;
        }
        const { pack } = row;
        const name = row.item.name;
        if (row.kind === "legacy") {
            void this.act(
                id,
                () => moveLegacyPack(client, pack),
                _t("telement|stickers|legacy_pack_moved"),
                _t("telement|stickers|legacy_pack_move_failed"),
            );
            return;
        }
        const remove = (): Promise<void> =>
            this.act(
                id,
                () => removeStickerPack(client, pack),
                _t("telement|stickers|pack_removed", { name }),
                removeFailed,
            );
        if (row.status !== StickerPackStatus.Created) {
            void remove();
            return;
        }
        void confirmPackDeletion(name, pack.stickers.length).then((confirmed) => {
            if (confirmed) void remove();
        });
    };
}
