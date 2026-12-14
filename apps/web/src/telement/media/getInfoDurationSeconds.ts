/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

/**
 * The length that an audio, voice or video message gives for its file, in seconds, or 0 when it gives none.
 *
 * @param mxEvent - The message.
 */
export function getInfoDurationSeconds(mxEvent: MatrixEvent): number {
    const durationMs = Number(mxEvent.getContent().info?.duration);
    return Number.isFinite(durationMs) && durationMs > 0 ? durationMs / 1000 : 0;
}
