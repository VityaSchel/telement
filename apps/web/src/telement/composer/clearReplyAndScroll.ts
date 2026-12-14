/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MatrixEvent } from "matrix-js-sdk/src/matrix";

import dis from "../../dispatcher/dispatcher";
import SettingsStore from "../../settings/SettingsStore";
import { TimelineRenderingType } from "../../contexts/RoomContext";

/** Where and how something sent from beside the composer, such as a GIF, a sticker or a video message, is sent. */
export interface ComposerSendOptions {
    /** The thread to send it in, if any. */
    threadId?: string | null;
    /** The message it replies to, if any. */
    replyTo?: MatrixEvent;
    /**
     * Where it was sent from, whose reply preview goes once it is sent: by default the thread when there is one, else
     * the room.
     */
    context?: TimelineRenderingType;
}

/** Does what the composer does once it sends a message: clears the reply being written and scrolls to the bottom. */
export function clearReplyAndScroll(options: ComposerSendOptions): void {
    const context = options.context ?? (options.threadId ? TimelineRenderingType.Thread : TimelineRenderingType.Room);
    if (options.replyTo) dis.dispatch({ action: "reply_to_event", event: null, context });
    if (SettingsStore.getValue("scrollToBottomOnMessageSent")) {
        dis.dispatch({ action: "scroll_to_bottom", timelineRenderingType: context });
    }
}
