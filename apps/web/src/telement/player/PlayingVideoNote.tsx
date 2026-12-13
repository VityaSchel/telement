/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useMemo, useSyncExternalStore } from "react";
import { VideoNoteBodyView } from "@element-hq/web-shared-components";

import { useTypedEventEmitterState } from "../../hooks/useEventEmitter";
import { VideoNoteBodyViewModel } from "../../viewmodels/telement/message-body/VideoNoteBodyViewModel";
import { MessagePlayer, MessagePlayerEvent } from "./MessagePlayer";
import { getVideoNoteAnchor, VideoNoteTrack, watchVideoNoteAnchor } from "./VideoNoteTrack";

/** The element of this one's that scrolls, such as the timeline a message is in. */
function scrollingAncestor(element: HTMLElement): HTMLElement | null {
    for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
        if (/auto|scroll/.test(getComputedStyle(ancestor).overflowY)) return ancestor;
    }
    return null;
}

/**
 * The area the playing note floats in a corner of: the timeline its message is in while its chat is open, else the
 * timeline of the chat open now, else the main area under the player's pane, as on the home screen.
 */
function floatingBounds(): DOMRect | null {
    const anchor = getVideoNoteAnchor();
    const timeline = (anchor && scrollingAncestor(anchor)) ?? document.querySelector(".mx_RoomView_messagePanel");
    if (timeline) return timeline.getBoundingClientRect();
    const main = document.querySelector(".mx_RoomView_wrapper")?.getBoundingClientRect();
    if (!main) return null;
    const pane = document.querySelector(".mx_RoomView_wrapper_player")?.getBoundingClientRect();
    const top = pane ? pane.bottom : main.top;
    return new DOMRect(main.left, top, main.width, main.bottom - top);
}

/**
 * Telement: the round video message the player plays, rendered from outside the timeline, so that it plays on in other
 * chats and screens. Its circle goes to the message's place while it shows, and floats in a corner otherwise.
 */
export function PlayingVideoNote(): JSX.Element | null {
    const player = MessagePlayer.instance;
    const note = useTypedEventEmitterState(player, MessagePlayerEvent.Update, () =>
        player.track instanceof VideoNoteTrack ? player.track.note : null,
    );
    const anchor = useSyncExternalStore(watchVideoNoteAnchor, getVideoNoteAnchor);
    const host = useMemo(() => ({ anchor, floatingBounds }), [anchor]);
    if (!(note instanceof VideoNoteBodyViewModel)) return null;
    return <VideoNoteBodyView vm={note} host={host} className="mx_VideoNoteBody" />;
}
