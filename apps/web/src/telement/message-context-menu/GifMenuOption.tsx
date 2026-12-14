/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { type MatrixClient, type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { SaveIcon, UnsaveIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { _t } from "../../languageHandler";
import { IconizedContextMenuOption } from "../../components/views/context_menus/IconizedContextMenu";
import { findSavedGifOfMessage } from "../gifs/gifLibrary";
import { toggleSavedGif } from "../gifs/toggleSavedGif";

interface Props {
    client: MatrixClient;
    /** The GIF message the message menu is for. */
    mxEvent: MatrixEvent;
    /** Closes the message menu. */
    onFinished: () => void;
}

/**
 * A GIF's item in the message menu, as Telegram's: Save GIF, which adds it to the user's GIFs in the GIFs tab, or
 * Remove from GIFs once it is there.
 */
export function GifMenuOption({ client, mxEvent, onFinished }: Readonly<Props>): JSX.Element {
    const saved = findSavedGifOfMessage(client, mxEvent) !== undefined;
    return (
        <IconizedContextMenuOption
            icon={saved ? <UnsaveIcon /> : <SaveIcon />}
            label={saved ? _t("telement|gifs|remove_from_gifs") : _t("telement|gifs|save_gif")}
            onClick={() => {
                onFinished();
                void toggleSavedGif(client, mxEvent);
            }}
        />
    );
}
