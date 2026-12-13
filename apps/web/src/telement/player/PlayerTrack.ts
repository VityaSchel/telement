/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

/** What a message the player plays is: a voice message or a round video message. */
export type PlayerTrackKind = "voice" | "video";

/**
 * A voice or video message as the player plays it, whichever view of the message started it.
 */
export interface PlayerTrack {
    readonly event: MatrixEvent;
    readonly kind: PlayerTrackKind;
    /** Whether it plays now. */
    readonly playing: boolean;
    /** How far it has played. */
    readonly positionSeconds: number;
    /** How long it lasts, 0 until known. */
    readonly durationSeconds: number;
    play(): Promise<void>;
    pause(): Promise<void>;
    /** Moves it to this time, playing on if it played. */
    seek(seconds: number): Promise<void>;
    /** Plays it at this multiple of its own speed. */
    setRate(rate: number): void;
    /** Stops it and lets go of it, which leaves it to the views that show it. */
    release(): void;
}

/** What a track tells the player. */
export interface PlayerTrackListener {
    /** It started or stopped playing, moved, or learned its length. */
    onTrackChange(track: PlayerTrack): void;
    /** It played to its end. */
    onTrackEnd(track: PlayerTrack): void;
}
