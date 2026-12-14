/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { _t } from "../../languageHandler";
import { askQuestion } from "../dialogs/askQuestion";

/**
 * Asks before a pack is shared, as sharing makes the pack and the user's Matrix ID public: the pack moves into a public
 * room of its own, which anyone with its link, or who sees a sticker sent from it, can find.
 *
 * @param name - The pack's name.
 * @param userId - The user's Matrix ID, which becomes public.
 * @returns whether the user confirmed.
 */
export function confirmPackSharing(name: string, userId: string): Promise<boolean> {
    return askQuestion({
        title: _t("telement|stickers|share_pack_title", { name }),
        description: _t("telement|stickers|share_pack_description", { userId }),
        button: _t("telement|stickers|share_pack_confirm"),
    });
}
