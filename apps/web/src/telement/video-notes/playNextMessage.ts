/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { EventType, type MatrixClient, type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { PlaybackQueue } from "../../audio/PlaybackQueue";
import { SDKContextClass } from "../../contexts/SDKContextClass";
import { isVoiceMessage } from "../../utils/EventUtils";
import { isVideoNote } from "./isVideoNote";
import { playVideoNote } from "./videoNotePlayback";

/**
 * Plays the voice or video message that comes right after a video note that ended, as Telegram does, skipping
 * events that aren't messages, such as reactions. A message of another kind in between stops the chain.
 */
export function playMessageAfter(client: MatrixClient, event: MatrixEvent): void {
    const room = client.getRoom(event.getRoomId());
    if (!room) return;
    const events = event.threadRootId
        ? (room.getThread(event.threadRootId)?.liveTimeline.getEvents() ?? [])
        : room.getLiveTimeline().getEvents();

    const index = events.findIndex((candidate) => candidate.getId() === event.getId());
    if (index < 0) return;
    for (const next of events.slice(index + 1)) {
        const type = next.getType();
        if (type !== EventType.RoomMessage && type !== EventType.Sticker) continue;
        if (isVideoNote(next.getContent())) {
            playVideoNote(next);
        } else if (isVoiceMessage(next)) {
            PlaybackQueue.forRoom(room.roomId, SDKContextClass.instance.roomViewStore).play(next.getId()!);
        }
        return;
    }
}
