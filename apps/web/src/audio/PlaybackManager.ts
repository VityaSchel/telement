/*
Copyright 2024 New Vector Ltd.
Copyright 2021 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type Playback, PlaybackState } from "./Playback";
import { ManagedPlayback } from "./ManagedPlayback";
import { DEFAULT_WAVEFORM } from "./consts";
import { pauseVideoNotes } from "../telement/video-notes/videoNotePlayback";

/**
 * Handles management of playback instances to ensure certain functionality, like
 * one playback operating at any one time.
 */
export class PlaybackManager {
    private static internalInstance: PlaybackManager;

    private instances: ManagedPlayback[] = [];
    private eventPlaybacks = new Map<string, { playback: Playback; views: number }>(); // keyed by event ID

    public static get instance(): PlaybackManager {
        if (!PlaybackManager.internalInstance) {
            PlaybackManager.internalInstance = new PlaybackManager();
        }
        return PlaybackManager.internalInstance;
    }

    /**
     * Pauses all other playback instances. If no playback is provided, all playing
     * instances are paused.
     * @param playback Optional. The playback to leave untouched.
     */
    public pauseAllExcept(playback?: Playback): void {
        // Telement: a video note playing with sound pauses too
        pauseVideoNotes();
        this.instances
            .filter((p) => p !== playback && p.currentState === PlaybackState.Playing)
            .forEach((p) => p.pause());
    }

    public destroyPlaybackInstance(playback: ManagedPlayback): void {
        this.instances = this.instances.filter((p) => p !== playback);
        const entry = this.findShared(playback);
        if (entry) this.eventPlaybacks.delete(entry[0]);
    }

    /**
     * Telement: takes a share of the playback of an event's clip that another view of the event already has, such as
     * the timeline's while the reply quote of the message or its thread shows it too. Every view then shows and
     * controls the one clip, so that a view loading or going away doesn't stop it or play it from the start.
     * @param eventId The ID of the event whose clip it plays.
     * @returns the playback, which the view gives back with {@link releasePlayback}, or undefined if no view has one.
     */
    public acquireEventPlayback(eventId: string): Playback | undefined {
        const shared = this.eventPlaybacks.get(eventId);
        if (!shared) return undefined;
        shared.views++;
        return shared.playback;
    }

    /**
     * Telement: creates the playback of an event's clip for its first view, which the views after it share (see
     * {@link acquireEventPlayback}), or takes a share of the one another view created while this one downloaded it.
     * @param eventId The ID of the event whose clip it plays.
     * @param buf The clip.
     * @param waveform The waveform to show until the clip's own is known.
     * @returns the playback, which the view gives back with {@link releasePlayback}.
     */
    public createEventPlayback(eventId: string, buf: ArrayBuffer, waveform = DEFAULT_WAVEFORM): Playback {
        const shared = this.acquireEventPlayback(eventId);
        if (shared) return shared;
        const playback = this.createPlaybackInstance(buf, waveform);
        this.eventPlaybacks.set(eventId, { playback, views: 1 });
        return playback;
    }

    /**
     * Telement: takes one more share of the playback of an event's clip, as the player does while it plays it, so that
     * it keeps playing once the views of the event go away.
     * @param playback A playback from {@link createEventPlayback}.
     * @returns whether it took one: a playback that isn't an event's is left to its view.
     */
    public holdPlayback(playback: Playback): boolean {
        const entry = this.findShared(playback);
        if (!entry) return false;
        entry[1].views++;
        return true;
    }

    /**
     * Telement: gives back a view's share of a playback, which is destroyed once no view of its event shows it.
     * @param playback A playback from {@link acquireEventPlayback}, {@link createEventPlayback} or
     *     {@link createPlaybackInstance}.
     */
    public releasePlayback(playback: Playback): void {
        const entry = this.findShared(playback);
        if (entry) {
            const [eventId, shared] = entry;
            if (--shared.views > 0) return;
            this.eventPlaybacks.delete(eventId);
        }
        playback.destroy();
    }

    public createPlaybackInstance(buf: ArrayBuffer, waveform = DEFAULT_WAVEFORM): Playback {
        const instance = new ManagedPlayback(this, buf, waveform);
        this.instances.push(instance);
        return instance;
    }

    private findShared(playback: Playback): [string, { playback: Playback; views: number }] | undefined {
        for (const entry of this.eventPlaybacks) {
            if (entry[1].playback === playback) return entry;
        }
        return undefined;
    }
}
