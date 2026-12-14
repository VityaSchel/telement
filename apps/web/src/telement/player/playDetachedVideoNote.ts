/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { MediaEventHelper } from "../../utils/MediaEventHelper";

/**
 * Plays a round video message that no tile shows, as the next one of a chat that isn't open, from a view model of its
 * own, which the player takes as it starts and lets go of once it ends. One that can't play goes at once.
 * @param event The round video message.
 * @param cancel Aborts once the user closes the player or plays another message, which drops the note while it loads.
 */
export async function playDetachedVideoNote(event: MatrixEvent, cancel: AbortSignal): Promise<void> {
    // Loaded as it is needed, as the view model loads the player itself
    const { VideoNoteBodyViewModel } = await import("../../viewmodels/telement/message-body/VideoNoteBodyViewModel");
    if (cancel.aborted) return;
    const helper = new MediaEventHelper(event);
    const note = new VideoNoteBodyViewModel({
        mxEvent: event,
        mediaEventHelper: helper,
        ownsMediaEventHelper: true,
        mediaVisible: true,
    });
    // A note disposed while it decrypts doesn't start once it has its video, nor pause what the user plays instead
    const drop = (): void => {
        if (!note.playing) note.dispose();
    };
    cancel.addEventListener("abort", drop);
    await note.playFromStart();
    cancel.removeEventListener("abort", drop);
    if (note.playing) return;
    note.dispose();
    // Disposed while it decrypted, the note destroyed the helper before the video's URL existed, so revoke it now
    helper.destroy();
}
