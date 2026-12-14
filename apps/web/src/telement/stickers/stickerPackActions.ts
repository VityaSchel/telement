/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MatrixClient } from "matrix-js-sdk/src/matrix";

import { _t } from "../../languageHandler";
import SettingsStore from "../../settings/SettingsStore";
import { SettingLevel } from "../../settings/SettingLevel";
import { type ImagePack, ImagePackStore, StickerPackStatus } from "./ImagePackStore";
import { ImagePackWriter, type PackLocation } from "./ImagePackWriter";

/**
 * Adds a pack the user can read to their own packs, as a copy in their pack room (see {@link ImagePackWriter.copyPack}).
 */
export function addStickerPack(client: MatrixClient, pack: ImagePack): Promise<PackLocation> {
    return ImagePackWriter.of(client).copyPack(pack);
}

/**
 * Takes a pack out of the user's packs, as its status says: a pack they made or copied is deleted, a pack they have a
 * copy of loses the copy, and a pack another client enabled is disabled. Packs the user hasn't added stay as they are.
 * Deleting a pack the user made can't be undone, so the caller asks first.
 */
export async function removeStickerPack(client: MatrixClient, pack: ImagePack): Promise<void> {
    const store = ImagePackStore.of(client);
    const writer = ImagePackWriter.of(client);
    const { roomId, stateKey } = pack;
    if (roomId === undefined || stateKey === undefined) return;

    switch (store.getPackStatus(pack)) {
        case StickerPackStatus.Created:
        case StickerPackStatus.Copy:
            return writer.deletePack(roomId, stateKey);
        case StickerPackStatus.Added: {
            const copy = store.findCopy(roomId, stateKey);
            if (copy?.roomId !== undefined && copy.stateKey !== undefined) {
                return writer.deletePack(copy.roomId, copy.stateKey);
            }
            return;
        }
        case StickerPackStatus.Enabled:
            return writer.disablePack(roomId, stateKey);
    }
}

/**
 * Shares a pack the user made, from a public room of its own (see {@link ImagePackWriter.sharePack}). Sharing makes
 * the pack and the user's Matrix ID public, so the caller asks first.
 */
export function sharePack(client: MatrixClient, pack: ImagePack): Promise<PackLocation> {
    return ImagePackWriter.of(client).sharePack(pack);
}

/**
 * Stops sharing a pack the user shared (see {@link ImagePackWriter.stopSharing}).
 */
export function stopSharingPack(client: MatrixClient, pack: ImagePack): Promise<void> {
    return ImagePackWriter.of(client).stopSharing(pack);
}

/**
 * Moves the legacy personal pack of older apps into the user's own packs: a copy in their pack room, after which
 * Telement no longer offers the legacy pack. Its account data stays for the apps that use it.
 */
export async function moveLegacyPack(client: MatrixClient, pack: ImagePack): Promise<PackLocation> {
    const location = await ImagePackWriter.of(client).copyPack(
        pack,
        pack.name ?? _t("telement|stickers|legacy_pack_copy_name"),
    );
    await SettingsStore.setValue("Stickers.legacyPackMoved", null, SettingLevel.ACCOUNT, true);
    return location;
}
