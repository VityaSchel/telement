/*
Copyright 2024 New Vector Ltd.
Copyright 2021, 2022 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";

import { type Playback, PlaybackState } from "./Playback";
import { UPDATE_EVENT } from "../stores/AsyncStore";
import { MatrixClientPeg } from "../MatrixClientPeg";

/**
 * Audio playback queue management for a given room. This keeps track of where the user
 * was at for each playback.
 *
 * Currently this is only intended to be used by voice messages.
 *
 * Telement: the player (`telement/player/MessagePlayer.ts`) plays the next voice or video message, in place of the
 * queue's autoplay, which knew only the messages the timeline showed and stopped at the first other message.
 */
export class PlaybackQueue {
    private static queues = new Map<string, PlaybackQueue>(); // keyed by room ID

    private lastStates = new WeakMap<Playback, PlaybackState | null>(); // the last state each playback told us about
    private clockStates = new Map<string, number>(); // keyed by event ID

    /**
     * Create a PlaybackQueue for a given room.
     * @param room The room
     */
    public constructor(private room: Room) {
        this.loadClocks();
    }

    /**
     * Get the PlaybackQueue for a given room, creating it if necessary.
     * @param roomId The ID of the room
     * @returns The PlaybackQueue for the room
     */
    public static forRoom(roomId: string): PlaybackQueue {
        const cli = MatrixClientPeg.safeGet();
        const room = cli.getRoom(roomId);
        if (!room) throw new Error("Unknown room");
        if (PlaybackQueue.queues.has(room.roomId)) {
            return PlaybackQueue.queues.get(room.roomId)!;
        }
        const queue = new PlaybackQueue(room);
        PlaybackQueue.queues.set(room.roomId, queue);
        return queue;
    }

    private persistClocks(): void {
        localStorage.setItem(
            `mx_voice_message_clocks_${this.room.roomId}`,
            JSON.stringify(Array.from(this.clockStates.entries())),
        );
    }

    private loadClocks(): void {
        const val = localStorage.getItem(`mx_voice_message_clocks_${this.room.roomId}`);
        if (!!val) {
            this.clockStates = new Map<string, number>(JSON.parse(val));
            // Clean out any null values (from older versions)
            for (const [key, value] of this.clockStates.entries()) {
                if (value == null) {
                    this.clockStates.delete(key);
                }
            }
        }
    }

    public unsortedEnqueue(mxEvent: MatrixEvent, playback: Playback): void {
        // Telement: every view of a message shares its playback, which is listened to once
        if (this.lastStates.has(playback)) return;
        this.lastStates.set(playback, null);
        // We don't ever detach our listeners: we expect the Playback to clean up for us
        playback.on(UPDATE_EVENT, (state) => this.onPlaybackStateChange(playback, mxEvent, state));
        playback.clockInfo.liveData.onUpdate((clock) => this.onPlaybackClock(playback, mxEvent, clock));
    }

    private onPlaybackStateChange(playback: Playback, mxEvent: MatrixEvent, newState: PlaybackState): void {
        // A playback that stops has only reached its end if it was playing. Otherwise it has just got ready, as when a
        // message scrolled far away shows again: it picks up where the user got to.
        const hasEnded = newState === PlaybackState.Stopped && this.lastStates.get(playback) === PlaybackState.Playing;
        this.lastStates.set(playback, newState);

        // Remember where the user got to in playback
        const currentClockState = this.clockStates.get(mxEvent.getId()!);
        if (newState === PlaybackState.Stopped && currentClockState !== undefined && !hasEnded) {
            void playback.skipTo(currentClockState);
        } else if (hasEnded) {
            // Remove the now-useless clock for some space savings
            this.clockStates.delete(mxEvent.getId()!);
        }

        // Only persist clock information on pause/stop (end) to avoid overwhelming the storage.
        // This should get triggered from normal voice message component unmount due to the playback
        // stopping itself for cleanup.
        if (newState === PlaybackState.Paused || newState === PlaybackState.Stopped) {
            this.persistClocks();
        }
    }

    private onPlaybackClock(playback: Playback, mxEvent: MatrixEvent, clocks: number[]): void {
        if (playback.currentState !== PlaybackState.Playing && playback.currentState !== PlaybackState.Paused) return; // ignore pre-ready values

        this.clockStates.set(mxEvent.getId()!, clocks[0]); // [0] is the current seek position
    }
}
