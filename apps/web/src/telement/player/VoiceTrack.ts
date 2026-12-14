/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { type Playback, PlaybackState } from "../../audio/Playback";
import { PlaybackManager } from "../../audio/PlaybackManager";
import { UPDATE_EVENT } from "../../stores/AsyncStore";
import { type PlayerTrack, type PlayerTrackListener } from "./PlayerTrack";

/**
 * A voice message as the player plays it: the playback its views share, of which the player holds a share too, so that
 * it keeps playing when the user leaves the chat and its views go away.
 */
export class VoiceTrack implements PlayerTrack {
    public readonly kind = "voice";
    private lastState: PlaybackState;
    private released = false;
    /** Whether the track holds a share of the playback, which only a playback of an event's clip has. */
    private readonly holding: boolean;

    /**
     * @param event The voice message.
     * @param playback Its playback, of which the track takes a share that {@link release} gives back.
     * @param listener Told of what happens to it.
     */
    public constructor(
        public readonly event: MatrixEvent,
        private readonly playback: Playback,
        private readonly listener: PlayerTrackListener,
    ) {
        this.lastState = playback.currentState;
        this.holding = PlaybackManager.instance.holdPlayback(playback);
        playback.on(UPDATE_EVENT, this.onState);
    }

    public get playing(): boolean {
        return this.playback.currentState === PlaybackState.Playing;
    }

    public get positionSeconds(): number {
        return this.playback.timeSeconds;
    }

    public get durationSeconds(): number {
        return this.playback.durationSeconds;
    }

    /** Whether this track plays this playback. */
    public plays(playback: Playback): boolean {
        return this.playback === playback;
    }

    public async play(): Promise<void> {
        const state = this.playback.currentState;
        // The playback has nothing to play until it decodes, which a view may have started already
        if (state === PlaybackState.Decoding) {
            await this.playback.prepare();
        } else if (state === PlaybackState.Preparing) {
            await new Promise((resolve) => this.playback.once(PlaybackState.Stopped, resolve));
        }
        // The user may have closed the player or played another message meanwhile
        if (this.released) return;
        await this.playback.play();
    }

    public pause(): Promise<void> {
        return this.playback.pause();
    }

    public seek(seconds: number): Promise<void> {
        return this.playback.skipTo(seconds);
    }

    public setRate(rate: number): void {
        this.playback.rate = rate;
    }

    public release(): void {
        if (this.released) return;
        this.released = true;
        this.playback.off(UPDATE_EVENT, this.onState);
        if (this.playback.currentState === PlaybackState.Playing) void this.playback.pause();
        if (this.holding) PlaybackManager.instance.releasePlayback(this.playback);
    }

    private onState = (state: PlaybackState): void => {
        // A playback that stops has reached its end only if it was playing; otherwise it just got ready
        const ended = state === PlaybackState.Stopped && this.lastState === PlaybackState.Playing;
        this.lastState = state;
        if (ended) this.listener.onTrackEnd(this);
        else this.listener.onTrackChange(this);
    };
}
