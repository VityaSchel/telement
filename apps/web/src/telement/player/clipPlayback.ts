/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type IContent, type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { type Playback } from "../../audio/Playback";
import { PlaybackManager } from "../../audio/PlaybackManager";

/** The waveform an audio message carries (MSC1767), scaled to the 0 to 1 a playback takes. */
export function voiceWaveform(content: IContent): number[] | undefined {
    return content["org.matrix.msc1767.audio"]?.waveform?.map((sample: number) => sample / 1024);
}

/**
 * A playback of an audio message's file, starting with the waveform and length the message carries: the one its views
 * share when the message has an ID, else one of its own.
 */
export function createClipPlayback(event: MatrixEvent, buffer: ArrayBuffer): Playback {
    const waveform = voiceWaveform(event.getContent());
    const eventId = event.getId();
    const playback = eventId
        ? PlaybackManager.instance.createEventPlayback(eventId, buffer, waveform)
        : PlaybackManager.instance.createPlaybackInstance(buffer, waveform);
    playback.clockInfo.populatePlaceholdersFrom(event);
    return playback;
}
