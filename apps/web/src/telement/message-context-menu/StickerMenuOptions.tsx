/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { type MatrixClient, type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { FavouriteIcon, StickerIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { _t } from "../../languageHandler";
import {
    IconizedContextMenuOption,
    IconizedContextMenuOptionList,
} from "../../components/views/context_menus/IconizedContextMenu";
import { isFavoriteSticker, stickerEntryFromContent } from "../stickers/stickerCollections";
import { toggleFavoriteSticker } from "../stickers/toggleFavoriteSticker";
import { openStickerSheetForEvent } from "../stickers/StickerPackSheet";

interface Props {
    client: MatrixClient;
    /** The sticker the message menu is for. */
    mxEvent: MatrixEvent;
    /** Closes the message menu. */
    onFinished: () => void;
}

/**
 * A sticker's items in the message menu, as Telegram's: View pack, which opens its pack's preview, and Add to favorites
 * or Remove from favorites.
 */
export function StickerMenuOptions({ client, mxEvent, onFinished }: Readonly<Props>): JSX.Element | null {
    const sticker = stickerEntryFromContent(mxEvent.getContent());
    if (!sticker) return null;
    const favorite = isFavoriteSticker(client, sticker.url);

    return (
        <IconizedContextMenuOptionList>
            <IconizedContextMenuOption
                icon={<StickerIcon />}
                label={_t("telement|stickers|view_pack")}
                onClick={() => {
                    onFinished();
                    openStickerSheetForEvent(client, mxEvent);
                }}
            />
            <IconizedContextMenuOption
                icon={<FavouriteIcon />}
                label={
                    favorite ? _t("telement|stickers|remove_from_favorites") : _t("telement|stickers|add_to_favorites")
                }
                onClick={() => {
                    onFinished();
                    void toggleFavoriteSticker(client, sticker);
                }}
            />
        </IconizedContextMenuOptionList>
    );
}
