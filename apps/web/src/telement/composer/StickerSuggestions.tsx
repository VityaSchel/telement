/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type Ref, useEffect } from "react";
import type { Room } from "matrix-js-sdk/src/matrix";
import { type StickerSuggestionsHandle, useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import { useMatrixClientContext } from "../../contexts/MatrixClientContext";
import { useScopedRoomContext } from "../../contexts/ScopedRoomContext";
import { type ComposerMessage } from "../stickers/messageEmoji";
import { StickerSuggestionsViewModel } from "../../viewmodels/telement/stickers/StickerSuggestionsViewModel";
import { StickerSuggestionsPanel } from "./StickerSuggestionsPanel";

interface StickerSuggestionsProps {
    /** The room the composer writes in. */
    room: Room;
    /** The thread the composer writes in, if any. */
    threadId: string | null;
    /** What the composer holds, or nothing when it holds more than a message, such as a voice message. */
    message: ComposerMessage | null;
    /** Clears the composer once a sticker is sent in place of its emoji. Read once, so it should stay the same. */
    onSent: () => void;
    /** Takes the keys typed in the composer first, while stickers are suggested. */
    ref?: Ref<StickerSuggestionsHandle>;
}

/**
 * Telegram's stickers suggested above the composer while the message is emoji alone. Each composer has its own,
 * created anew for another room or thread.
 */
export function StickerSuggestions({
    room,
    threadId,
    message,
    onSent,
    ref,
}: Readonly<StickerSuggestionsProps>): JSX.Element {
    const client = useMatrixClientContext();
    const { timelineRenderingType } = useScopedRoomContext("timelineRenderingType");
    const vm = useCreateAutoDisposedViewModel(
        () =>
            new StickerSuggestionsViewModel({
                client,
                room,
                threadId,
                timelineRenderingType,
                onSent,
            }),
    );
    useEffect(() => vm.setMessage(message), [vm, message]);
    return <StickerSuggestionsPanel vm={vm} ref={ref} />;
}
