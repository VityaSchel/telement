/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MatrixClient } from "matrix-js-sdk/src/matrix";

import Modal from "../../Modal";
import type { NewPack } from "./ImagePackWriter";
import { StickerPackEditorCloseGuard, StickerPackEditorDialog } from "./StickerPackEditorDialog";

/**
 * What the pack editor opens on: a pack, by its room and state key, or a room to create a pack in.
 */
export interface PackEditorTarget {
    roomId: string;
    /** The pack's state key; absent to create a pack in the room. */
    stateKey?: string;
}

/**
 * Opens the pack editor, through which every "Create a pack" and "Edit pack" goes: on one of the user's own packs or a
 * room's pack they may change, on a new pack in a room, or, without a target, on a new pack of their own. A click
 * beside it closes it like its ×, asking first when there are changes.
 *
 * @param draft - What a new pack opens with, such as an imported set to review before saving.
 */
export function openPackEditor(client: MatrixClient, target?: PackEditorTarget, draft?: NewPack): void {
    const guard = new StickerPackEditorCloseGuard();
    Modal.createDialog(StickerPackEditorDialog, { client, target, draft, guard }, undefined, false, false, {
        onBeforeClose: async (reason) => (reason === "backgroundClick" ? guard.confirmClose() : true),
    });
}
