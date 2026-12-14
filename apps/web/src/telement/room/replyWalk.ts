/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { type TimelineRenderingType } from "../../contexts/RoomContext";
import { type ActionPayload } from "../../dispatcher/payloads";
import shouldHideEvent from "../../shouldHideEvent";
import { isContentActionable } from "../../utils/EventUtils";

/**
 * Asks the room to reply to the message before or after the current reply target, as Telegram Desktop's Ctrl+Up and
 * Ctrl+Down do. The composer sends it only while empty or already choosing, as otherwise the keys move the caret.
 */
export const WALK_REPLY_TARGET = "telement_walk_reply_target";

/** The payload of {@link WALK_REPLY_TARGET}. */
export interface WalkReplyTargetPayload extends ActionPayload {
    action: typeof WALK_REPLY_TARGET;
    /** Towards older messages, or newer ones. */
    direction: "previous" | "next";
    /** The timeline whose composer the keys were pressed in. */
    timelineRenderingType: TimelineRenderingType;
}

/**
 * Finds the message to reply to before or after the current one, among those the timeline shows and one can reply to,
 * so edits and poll ends are skipped. Going back with no reply starts from the newest; going forward past the newest
 * stops replying (`null`). `undefined` means there's nothing to do.
 *
 * @param events - The timeline's events, oldest first.
 * @param currentEventId - The message replied to now, if any.
 */
export function findReplyTarget(
    events: MatrixEvent[],
    currentEventId: string | undefined,
    direction: WalkReplyTargetPayload["direction"],
): MatrixEvent | null | undefined {
    // Actionable first, so hiding isn't checked for every membership event on each key press
    const messages = events.filter((event) => isContentActionable(event) && !shouldHideEvent(event));
    const current = messages.findIndex((event) => event.getId() === currentEventId);
    if (direction === "previous") {
        return current === -1 ? messages.at(-1) : messages[current - 1];
    }
    if (current === -1) return undefined;
    return messages[current + 1] ?? null;
}

/**
 * The message the composer's keys chose to reply to, until the reply is sent, cancelled or given another target.
 *
 * @param replyToEvent - The message the composer replies to now, if any.
 * @param keyboardReplyEventId - The message the composer's keys chose last, if any.
 */
export function replyWalkEventId({
    replyToEvent,
    keyboardReplyEventId,
}: {
    replyToEvent?: MatrixEvent;
    keyboardReplyEventId?: string;
}): string | undefined {
    return keyboardReplyEventId === replyToEvent?.getId() ? keyboardReplyEventId : undefined;
}
