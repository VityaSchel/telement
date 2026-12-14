/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MatrixClient } from "matrix-js-sdk/src/matrix";

import Modal from "../../Modal";
import { _t } from "../../languageHandler";
import { StickerPackEditorViewModel } from "../../viewmodels/telement/stickers/StickerPackEditorViewModel";
import type { StickerPackDraft } from "./importStickerPack";
import { StickerPackEditorDialog } from "./StickerPackEditorDialog";

/**
 * What the pack editor opens on: a pack, by its room and state key, or a room to create a pack in.
 */
export interface PackEditorTarget {
    roomId: string;
    /** The pack's state key; absent to create a pack in the room. */
    stateKey?: string;
}

function editorTitle(target?: PackEditorTarget, draft?: StickerPackDraft): string {
    if (target?.stateKey !== undefined) return _t("telement|stickers|edit_pack");
    if (draft) return _t("telement|stickers|import_pack");
    return _t("telement|stickers|create_pack");
}

/**
 * Opens the editor as a dialog that a click beside closes like its ×, asking first when there are changes. Its view
 * model lasts as long as the dialog is open rather than while it shows: the app shows one dialog at a time, so a
 * question asked over the editor takes it away until it is answered, and the editor must come back as it was.
 *
 * @returns whether Done saved the pack, once the editor closes
 */
function openEditorDialog(client: MatrixClient, target?: PackEditorTarget, draft?: StickerPackDraft): Promise<boolean> {
    let close = (_saved?: boolean): void => {};
    const vm = new StickerPackEditorViewModel({ client, target, draft, onFinished: (saved) => close(saved) });
    const dialog = Modal.createDialog(
        StickerPackEditorDialog,
        { vm, title: editorTitle(target, draft) },
        undefined,
        false,
        false,
        { onBeforeClose: async (reason) => (reason === "backgroundClick" ? vm.confirmClose() : true) },
    );
    close = dialog.close;
    return dialog.finished.then(([saved]) => {
        vm.dispose();
        return saved === true;
    });
}

/**
 * Opens the pack editor, through which every "Create a pack" and "Edit pack" goes: on one of the user's own packs or a
 * room's pack they may change, on a new pack in a room, or, without a target, on a new pack of their own.
 */
export function openPackEditor(client: MatrixClient, target?: PackEditorTarget): void {
    void openEditorDialog(client, target);
}

/**
 * Opens the pack editor on a pack of an imported set (see `planStickerPackImport`), whose stickers upload as it opens,
 * to review before Done saves it among the user's own packs.
 *
 * @returns whether Done saved the pack, once the editor closes
 */
export function openImportEditor(client: MatrixClient, draft: StickerPackDraft): Promise<boolean> {
    return openEditorDialog(client, undefined, draft);
}
