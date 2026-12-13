/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { _t } from "../../languageHandler";
import Modal from "../../Modal";
import QuestionDialog from "../../components/views/dialogs/QuestionDialog";

/**
 * Asks before a pack is shared, as sharing makes the pack and the user's Matrix ID public: the pack moves into a public
 * room of its own, which anyone with its link, or who sees a sticker sent from it, can find.
 *
 * @param name - The pack's name.
 * @param userId - The user's Matrix ID, which becomes public.
 * @returns whether the user confirmed.
 */
export async function confirmPackSharing(name: string, userId: string): Promise<boolean> {
    const title = _t("telement|stickers|share_pack_title", { name });
    const { finished } = Modal.createDialog(QuestionDialog, {
        title,
        ariaLabel: title,
        description: _t("telement|stickers|share_pack_description", { userId }),
        button: _t("telement|stickers|share_pack_confirm"),
    });
    const [confirmed] = await finished;
    return !!confirmed;
}
