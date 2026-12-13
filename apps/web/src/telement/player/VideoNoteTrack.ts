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
    readonly isDisposed: boolean;
    subscribe(listener: () => void): () => void;
    resume(): void;
    pause(): void;
    seekTo(seconds: number): void;
    /** Stops it playing with sound, back to its silent loop. */
    stop(): void;
    dispose(): void;
}

/** How many tiles show each note, which the player keeps while it plays even once they all went. */
const tileHolds = new WeakMap<PlayableVideoNote, number>();

/**
 * A round video message as the player plays it: its view model, which the player keeps while it plays, so that it
 * plays on, floating, in other chats, and the timeline's tile uses again when it shows the message again.
 */
export class VideoNoteTrack implements PlayerTrack {
    public readonly kind = "video";
    private released = false;
    private readonly unsubscribe: () => void;

    /**
     * @param note The note's view model.
     * @param listener Told of what happens to it.
     */
    public constructor(
        public readonly note: PlayableVideoNote,
        listener: PlayerTrackListener,
    ) {
        this.unsubscribe = note.subscribe(() => listener.onTrackChange(this));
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
        if (this.released) return;
        this.released = true;
        this.unsubscribe();
        this.note.stop();
        if (!tileHolds.get(this.note)) this.note.dispose();
    }
}

/** A tile shows the note. */
export function holdVideoNote(note: PlayableVideoNote): void {
    tileHolds.set(note, (tileHolds.get(note) ?? 0) + 1);
}

/**
 * A tile no longer shows the note, which goes unless the player plays it.
 * @param playedByPlayer Whether the player's track is this note.
 */
export function releaseVideoNote(note: PlayableVideoNote, playedByPlayer: boolean): void {
    const holds = (tileHolds.get(note) ?? 1) - 1;
    tileHolds.set(note, holds);
    if (holds <= 0 && !playedByPlayer && !note.isDisposed) note.dispose();
}

type AnchorListener = () => void;
const anchors: HTMLElement[] = [];
const anchorListeners = new Set<AnchorListener>();

/**
 * The place of the playing note in the timeline, where the player's circle goes: the one shown last, as when its thread
 * opens beside the timeline.
 */
export function getVideoNoteAnchor(): HTMLElement | null {
    return anchors.at(-1) ?? null;
}

/** A tile shows the place of the playing note, or no longer does. */
export function setVideoNoteAnchor(element: HTMLElement, shown: boolean): void {
    const index = anchors.indexOf(element);
    if (shown && index < 0) anchors.push(element);
    else if (!shown && index >= 0) anchors.splice(index, 1);
    else return;
    for (const listener of anchorListeners) listener();
}

/** Calls back whenever the playing note's place changes. */
export function watchVideoNoteAnchor(listener: AnchorListener): () => void {
    anchorListeners.add(listener);
    return () => anchorListeners.delete(listener);
}
