/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { MessagePlayerView, useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import { useTypedEventEmitterState } from "../../hooks/useEventEmitter";
import { MessagePlayerViewModel } from "../../viewmodels/telement/player/MessagePlayerViewModel";
import { MessagePlayer, MessagePlayerEvent } from "./MessagePlayer";

/** The pane, while there is something to show. */
function Pane({ player, className }: Readonly<{ player: MessagePlayer; className?: string }>): JSX.Element {
    const vm = useCreateAutoDisposedViewModel(() => new MessagePlayerViewModel({ player }));
    return <MessagePlayerView vm={vm} className={className} />;
}

/**
 * The player of voice and video messages, under the chat's header or at the top of other screens, while a message
 * plays or is paused.
 */
export function MessagePlayerPane({ className }: Readonly<{ className?: string }>): JSX.Element | null {
    const player = MessagePlayer.instance;
    const hasTrack = useTypedEventEmitterState(player, MessagePlayerEvent.Update, () => player.track !== null);
    return hasTrack ? <Pane player={player} className={className} /> : null;
}
