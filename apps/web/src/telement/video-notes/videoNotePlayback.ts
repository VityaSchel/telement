/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Which video note plays with sound, so that voice messages and other media pause it, and which notes are in the
 * timeline, so that a voice message or a note that ends can play the next one, as Telegram plays voice and video
 * messages one after another.
 */

import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

/** A video note in the timeline. */
export interface VideoNotePlayer {
    /** Pauses it while it plays with sound. */
    pause(): void;
    /**
     * Plays it with sound from the start.
     * @param cancel Aborts once it is no longer wanted, which keeps it from starting once its video is decrypted.
     */
    playFromStart(cancel?: AbortSignal): void;
}

const notesInTimeline = new Map<MatrixEvent, VideoNotePlayer[]>();
let playingWithSound: VideoNotePlayer | null = null;

/**
 * Lists a note shown in the timeline under its event, which keeps being the same object when a note this device sent
 * gets its ID from the server. Other views of the note, such as its thread's root or the pinned messages card, are
 * listed after it, so that they come and go without taking it off the list.
 * @returns a function that takes it off the list.
 */
export function registerVideoNote(event: MatrixEvent, player: VideoNotePlayer): () => void {
    notesInTimeline.set(event, [...(notesInTimeline.get(event) ?? []), player]);
    return () => {
        const players = notesInTimeline.get(event)?.filter((listed) => listed !== player) ?? [];
        if (players.length > 0) notesInTimeline.set(event, players);
        else notesInTimeline.delete(event);
    };
}

/** Marks the note that plays with sound, or none. */
export function setPlayingVideoNote(player: VideoNotePlayer | null): void {
    playingWithSound = player;
}

/** Whether this note plays with sound. */
export function isPlayingVideoNote(player: VideoNotePlayer): boolean {
    return playingWithSound === player;
}

/** Pauses the note playing with sound, so that other media plays alone. */
export function pauseVideoNotes(): void {
    playingWithSound?.pause();
}

/**
 * Plays the note of this event with sound from the start, if the timeline shows it.
 * @param cancel Aborts once the note is no longer wanted, while its video may still be decrypting.
 * @returns whether it did.
 */
export function playVideoNote(event: MatrixEvent, cancel?: AbortSignal): boolean {
    const player = notesInTimeline.get(event)?.[0];
    player?.playFromStart(cancel);
    return !!player;
}
