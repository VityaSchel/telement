/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { THREAD_RELATION_TYPE } from "matrix-js-sdk/src/matrix";
import { GifPickerView, useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import { useMatrixClientContext } from "../../contexts/MatrixClientContext";
import { useScopedRoomContext } from "../../contexts/ScopedRoomContext";
import { GifPickerViewModel } from "../../viewmodels/telement/gifs/GifPickerViewModel";
import type { StickersTabProps } from "./StickersTab";

export interface GifsTabProps extends StickersTabProps {
    /** The GIPHY key GIF search uses. */
    apiKey: string;
}

/**
 * The composer drawer's GIFs tab, which sends GIFs where the composer would send a message: in its thread, as a reply
 * to the message it replies to.
 */
export function GifsTab({ room, relation, replyToEvent, apiKey, onFinished }: Readonly<GifsTabProps>): JSX.Element {
    const client = useMatrixClientContext();
    const { timelineRenderingType } = useScopedRoomContext("timelineRenderingType");
    const vm = useCreateAutoDisposedViewModel(
        () =>
            new GifPickerViewModel({
                client,
                room,
                threadId: relation?.rel_type === THREAD_RELATION_TYPE.name ? relation.event_id : null,
                replyToEvent,
                timelineRenderingType,
                apiKey,
                onFinished,
            }),
    );
    return <GifPickerView vm={vm} />;
}
