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
 */
export async function playDetachedVideoNote(event: MatrixEvent): Promise<void> {
    // Loaded as it is needed, as the view model loads the player itself
    const { VideoNoteBodyViewModel } = await import("../../viewmodels/telement/message-body/VideoNoteBodyViewModel");
    const note = new VideoNoteBodyViewModel({
        mxEvent: event,
        mediaEventHelper: new MediaEventHelper(event),
        ownsMediaEventHelper: true,
        mediaVisible: true,
    });
    await note.playFromStart();
    if (!note.playing && !note.isDisposed) note.dispose();
}
