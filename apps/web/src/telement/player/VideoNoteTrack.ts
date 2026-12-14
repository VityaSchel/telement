/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { type PlayerTrack, type PlayerTrackListener } from "./PlayerTrack";

/** What the player needs of a round video message's view model. */
export interface PlayableVideoNote {
    readonly event: MatrixEvent;
    readonly playing: boolean;
    readonly currentTimeSeconds: number;
    readonly durationSeconds: number;
    subscribe(listener: () => void): () => void;
    /** Calls back when it played to its end with sound, back in its silent loop. */
    subscribeToEnd(listener: () => void): () => void;
    /** Plays on where it was paused, or from the start once it ended. */
    resume(): void;
    pause(): void;
    seekTo(seconds: number): void;
    /** Stops it playing with sound, back to its silent loop. */
    stop(): void;
    dispose(): void;
}

/** How many tiles show each note, which the player keeps while it plays even once they all went. */
const tileHolds = new WeakMap<PlayableVideoNote, number>();
/** The notes the player's track plays. */
const playedNotes = new WeakSet<PlayableVideoNote>();

/**
 * A round video message as the player plays it: its view model, which the player keeps while it plays, so that it
 * plays on, floating, in other chats, and the timeline's tile uses again when it shows the message again.
 */
export class VideoNoteTrack implements PlayerTrack {
    public readonly kind = "video";
    private readonly unsubscribe: () => void;
    private readonly unsubscribeEnd: () => void;

    public constructor(
        public readonly note: PlayableVideoNote,
        listener: PlayerTrackListener,
    ) {
        playedNotes.add(note);
        this.unsubscribe = note.subscribe(() => listener.onTrackChange(this));
        this.unsubscribeEnd = note.subscribeToEnd(() => listener.onTrackEnd(this));
    }

    public get event(): MatrixEvent {
        return this.note.event;
    }

    public get playing(): boolean {
        return this.note.playing;
    }

    public get positionSeconds(): number {
        return this.note.currentTimeSeconds;
    }

    public get durationSeconds(): number {
        return this.note.durationSeconds;
    }

    public async play(): Promise<void> {
        this.note.resume();
    }

    public async pause(): Promise<void> {
        this.note.pause();
    }

    public async seek(seconds: number): Promise<void> {
        this.note.seekTo(seconds);
    }

    /** The note follows the device's speed itself. */
    public setRate(): void {}

    public release(): void {
        playedNotes.delete(this.note);
        this.unsubscribe();
        this.unsubscribeEnd();
        this.note.stop();
        if (!tileHolds.get(this.note)) this.note.dispose();
    }
}

/** Counts a tile that shows the note. */
export function holdVideoNote(note: PlayableVideoNote): void {
    tileHolds.set(note, (tileHolds.get(note) ?? 0) + 1);
}

/**
 * Uncounts a tile that showed the note, and disposes of it once no tile shows it and the player doesn't play it.
 */
export function releaseVideoNote(note: PlayableVideoNote): void {
    const holds = (tileHolds.get(note) ?? 1) - 1;
    tileHolds.set(note, holds);
    if (holds <= 0 && !playedNotes.has(note)) note.dispose();
}
