/*
Copyright 2024 New Vector Ltd.
Copyright 2020 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { type Preview } from "./Preview";
import { type TagID } from "../../room-list-v3/skip-list/tag";
import { getSenderName, isSelf, shouldPrefixMessagesIn } from "./utils";
import { _t } from "../../../languageHandler";
import { readStickerEmoji } from "../../../telement/stickers/stickerEmoji";

export class StickerEventPreview implements Preview {
    public getTextFor(event: MatrixEvent, tagId?: TagID, isThread?: boolean): string | null {
        // Telement: Telegram's "😀 Sticker", from the sticker's emoji, rather than its text, which other apps can make
        // a long description
        const emoji = readStickerEmoji(event.getContent())[0];
        const sticker = _t("telement|stickers|sticker");
        const stickerName = emoji ? `${emoji} ${sticker}` : sticker;

        if (isThread || isSelf(event) || !shouldPrefixMessagesIn(event.getRoomId()!, tagId)) {
            return stickerName;
        } else {
            return _t("event_preview|m.sticker", { senderName: getSenderName(event), stickerName });
        }
    }
}
