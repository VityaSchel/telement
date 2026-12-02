/*
Copyright 2024 New Vector Ltd.
Copyright 2021 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { SimpleObservable } from "matrix-widget-api";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { type IDestroyable } from "../utils/IDestroyable";

/**
 * Tracks the position in an audio clip for the interface, as informed by managed playback.
 *
 * Telement: the position is the one of the media element that plays the clip, which follows the clip at whatever speed
 * it plays and wherever it was sought to, so the clock, the progress and the seek bar move at the playback's speed.
 * While the clip plays, the clock checks the element ten times a second and tells its listeners when the position
 * changed; on a pause, stop or seek, the Playback class asks it to tell them at once.
 *
 * Note that the clip duration is fed to the clock: this is to ensure that we have the most accurate time possible to
 * present.
 */
export class PlaybackClock implements IDestroyable {
    private media?: Pick<HTMLMediaElement, "currentTime">;
    private lastCheck = 0;
    private observable = new SimpleObservable<number[]>();
    private timerId?: number;
    private clipDuration = 0;
    private placeholderDuration = 0;

    public get durationSeconds(): number {
        return this.clipDuration || this.placeholderDuration;
    }

    public set durationSeconds(val: number) {
        this.clipDuration = val;
        this.observable.update([this.timeSeconds, this.clipDuration]);
    }

    public get timeSeconds(): number {
        return this.media?.currentTime || 0;
    }

    public get liveData(): SimpleObservable<number[]> {
        return this.observable;
    }

    private checkTime = (force = false): void => {
        const now = this.timeSeconds; // calculated dynamically
        if (this.lastCheck !== now || force) {
            this.observable.update([now, this.durationSeconds]);
            this.lastCheck = now;
        }
    };

    /**
     * Populates default information about the audio clip from the event body.
     * The placeholders will be overridden once known.
     * @param {MatrixEvent} event The event to use for placeholders.
     */
    public populatePlaceholdersFrom(event: MatrixEvent): void {
        const durationMs = Number(event.getContent()["info"]?.["duration"]);
        if (Number.isFinite(durationMs)) this.placeholderDuration = durationMs / 1000;
    }

    /**
     * Follows the media element that plays the clip.
     */
    public follow(media: Pick<HTMLMediaElement, "currentTime">): void {
        this.media = media;
    }

    public flagStart(): void {
        if (!this.timerId) {
            // 100ms interval to make sure the time is as accurate as possible without being overly insane
            this.timerId = window.setInterval(this.checkTime, 100);
        }
    }

    /**
     * Stops checking the position, after telling the listeners where the clip paused or stopped.
     */
    public flagStop(): void {
        this.flagSeek();
        window.clearInterval(this.timerId);
        this.timerId = undefined;
    }

    /**
     * Tells the listeners where the clip is now, as it was sought to.
     */
    public flagSeek(): void {
        this.checkTime(true);
    }

    public destroy(): void {
        this.observable.close();
        window.clearInterval(this.timerId);
    }
}
