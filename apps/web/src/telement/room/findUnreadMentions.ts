/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";

import { createUnmutedPushProcessor, getUnreadMessages } from "../room-list/countUnreadMessages";

/**
 * The {@link getUnreadMessages unread messages} of a room that mention the user, oldest first.
 */
export function findUnreadMentions(room: Room): MatrixEvent[] {
    const pushProcessor = createUnmutedPushProcessor(room);
    return getUnreadMessages(room)
        .filter((event) => pushProcessor.actionsForEvent(event).tweaks?.highlight)
        .reverse();
}
