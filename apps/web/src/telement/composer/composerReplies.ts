/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MatrixEvent } from "matrix-js-sdk/src/matrix";

/** The message each composer on screen is replying to, by its room and thread. */
const replies = new Map<string, MatrixEvent>();

function composerKey(roomId: string, threadId?: string | null): string {
    return JSON.stringify([roomId, threadId ?? null]);
}

/**
 * Tells which message the composer of a room, or of a thread of it, is replying to, or that it replies to none.
 */
export function setComposerReply(roomId: string, threadId: string | null | undefined, event?: MatrixEvent): void {
    const key = composerKey(roomId, threadId);
    if (event) replies.set(key, event);
    else replies.delete(key);
}

/**
 * The message the composer of a room, or of a thread of it, is replying to, so that what is sent there from elsewhere,
 * such as a sticker clicked in a pack's preview, replies to it as the composer would.
 */
export function getComposerReply(roomId: string, threadId?: string | null): MatrixEvent | undefined {
    return replies.get(composerKey(roomId, threadId));
}
