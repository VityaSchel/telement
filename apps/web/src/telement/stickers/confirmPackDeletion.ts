/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { _t } from "../../languageHandler";
import Modal from "../../Modal";
import QuestionDialog from "../../components/views/dialogs/QuestionDialog";

/**
 * Asks before a pack is deleted, as deleting can't be undone: for one of the user's own packs, that it goes on all
 * their devices, and for a room's pack, that it goes for everyone in the room. Stickers already sent stay.
 *
 * @param name - The pack's name.
 * @param count - How many stickers it has.
 * @param roomPack - Whether it is a room's own pack rather than one of the user's.
 * @returns whether the user confirmed.
 */
export async function confirmPackDeletion(name: string, count: number, roomPack = false): Promise<boolean> {
    const title = _t("telement|stickers|delete_pack_title", { name });
    const { finished } = Modal.createDialog(QuestionDialog, {
        title,
        // Named by its own title, not by that of the Settings dialog it often opens over
        ariaLabel: title,
        description: roomPack
            ? _t("telement|stickers|delete_room_pack_description", { count })
            : _t("telement|stickers|delete_pack_description", { count }),
        button: _t("telement|stickers|delete_pack"),
        danger: true,
    });
    const [confirmed] = await finished;
    return !!confirmed;
}
