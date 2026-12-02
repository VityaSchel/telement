/*
Copyright 2024 New Vector Ltd.
Copyright 2021 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// oxlint-disable-next-line no-restricted-imports
import EventEmitter from "events";
import { SimpleObservable } from "matrix-widget-api";
import { logger } from "matrix-js-sdk/src/logger";
import { clamp } from "@element-hq/web-shared-components";

import { UPDATE_EVENT } from "../stores/AsyncStore";
import { arrayFastResample } from "../utils/arrays";
import { type IDestroyable } from "../utils/IDestroyable";
import { PlaybackClock } from "./PlaybackClock";
import { createAudioContext, decodeOgg } from "./compat";
import { DEFAULT_WAVEFORM, PLAYBACK_WAVEFORM_SAMPLES } from "./consts";
import { PlaybackEncoder } from "../PlaybackEncoder";

export enum PlaybackState {
    Preparing = "preparing", // preparing to decode
    Decoding = "decoding",
    Stopped = "stopped", // no progress on timeline
    Paused = "paused", // some progress on timeline
    Playing = "playing", // active progress through timeline
}

const THUMBNAIL_WAVEFORM_SAMPLES = 100; // arbitrary: [30,120]

export interface PlaybackInterface {
    readonly currentState: PlaybackState;
    readonly liveData: SimpleObservable<number[]>;
    readonly timeSeconds: number;
    readonly durationSeconds: number;
    skipTo(timeSeconds: number): Promise<void>;
}

export class Playback extends EventEmitter implements IDestroyable, PlaybackInterface {
    /**
     * Stable waveform for representing a thumbnail of the media. Values are
     * guaranteed to be between zero and one, inclusive.
     */
    public readonly thumbnailWaveform: number[];

    private readonly context: AudioContext;
    private state = PlaybackState.Decoding;
    private audioBuf?: AudioBuffer;
    private element?: HTMLAudioElement;
    private resampledWaveform: number[];
    private waveformObservable = new SimpleObservable<number[]>();
    private readonly clock: PlaybackClock;
    private readonly fileSize: number;
    private speed = 1;

    /**
     * Creates a new playback instance from a buffer.
     * @param {ArrayBuffer} buf The buffer containing the sound sample.
     * @param {number[]} seedWaveform Optional seed waveform to present until the proper waveform
     * can be calculated. Contains values between zero and one, inclusive.
     */
    public constructor(
        private buf: ArrayBuffer,
        seedWaveform = DEFAULT_WAVEFORM,
    ) {
        super();
        // Capture the file size early as reading the buffer will result in a 0-length buffer left behind
        this.fileSize = this.buf.byteLength;
        this.context = createAudioContext();
        this.resampledWaveform = arrayFastResample(seedWaveform ?? DEFAULT_WAVEFORM, PLAYBACK_WAVEFORM_SAMPLES);
        this.thumbnailWaveform = arrayFastResample(seedWaveform ?? DEFAULT_WAVEFORM, THUMBNAIL_WAVEFORM_SAMPLES);
        this.waveformObservable.update(this.resampledWaveform);
        this.clock = new PlaybackClock();
    }

    /**
     * Telement: how fast the clip plays, as a multiple of its own speed, keeping its pitch. Voice messages play at the
     * speed of the pill beside their length.
     */
    public get rate(): number {
        return this.speed;
    }

    public set rate(rate: number) {
        this.speed = rate;
        if (this.element) this.applyRate(this.element);
    }

    /**
     * Size of the audio clip in bytes. May be zero if unknown. This is updated
     * when the playback goes through phase changes.
     */
    public get sizeBytes(): number {
        return this.fileSize;
    }

    /**
     * Stable waveform for the playback. Values are guaranteed to be between
     * zero and one, inclusive.
     */
    public get waveform(): number[] {
        return this.resampledWaveform;
    }

    public get waveformData(): SimpleObservable<number[]> {
        return this.waveformObservable;
    }

    public get clockInfo(): PlaybackClock {
        return this.clock;
    }

    public get liveData(): SimpleObservable<number[]> {
        return this.clock.liveData;
    }

    public get timeSeconds(): number {
        return this.clock.timeSeconds;
    }

    public get durationSeconds(): number {
        return this.clock.durationSeconds;
    }

    public get currentState(): PlaybackState {
        return this.state;
    }

    public get isPlaying(): boolean {
        return this.currentState === PlaybackState.Playing;
    }

    public emit(event: PlaybackState, ...args: any[]): boolean {
        this.state = event;
        super.emit(event, ...args);
        super.emit(UPDATE_EVENT, event, ...args);
        return true; // we don't ever care if the event had listeners, so just return "yes"
    }

    public destroy(): void {
        // Telement: downstream callers hear where the clip got to before the user triggered an unload, but not that it
        // stopped: its views went away, the clip didn't end, so the voice message queue mustn't play the next one.
        this.clock.flagStop();
        this.removeAllListeners();
        this.clock.destroy();
        this.waveformObservable.close();
        if (this.element) {
            this.element.removeEventListener("ended", this.onPlaybackEnd);
            this.element.removeEventListener("pause", this.onElementPause);
            this.element.removeEventListener("play", this.onElementPlay);
            this.element.pause();
            URL.revokeObjectURL(this.element.src);
            this.element.remove();
        }
    }

    public async prepare(): Promise<void> {
        // don't attempt to decode the media again
        // AudioContext.decodeAudioData detaches the array buffer `this.buf`
        // meaning it cannot be re-read
        if (this.state !== PlaybackState.Decoding) {
            return;
        }

        this.state = PlaybackState.Preparing;

        // Telement: every clip plays through an audio element, which can play it faster while keeping its pitch, as
        // a buffer played by the audio context can't: that one sounds higher as it goes faster. Clips of up to 5mb are
        // also decoded, for their waveform. The point where we stop decoding is fairly arbitrary, though we don't
        // want it to be too low: voice messages want to show a waveform but audio messages do not. Overall, the point
        // of this is to avoid memory-related issues due to storing a massive audio buffer in memory, as that can
        // balloon to far greater than the input buffer's byte length.
        if (this.buf.byteLength > 5 * 1024 * 1024) {
            // 5mb
            logger.log("Audio file too large: processing through <audio /> element");
            const element = this.createElement();
            const deferred = Promise.withResolvers<unknown>();
            element.onloadeddata = deferred.resolve;
            element.onerror = deferred.reject;
            element.src = URL.createObjectURL(new Blob([this.buf]));
            await deferred.promise; // make sure the audio element is ready for us
        } else {
            // decodeAudioData detaches the buffer it is given, so what the element plays and the copy the fallback
            // needs have to be taken before we call it rather than inside the error handler.
            let playable = new Blob([this.buf]);
            const fallbackBuf = this.buf.slice(0);
            try {
                this.audioBuf = await this.context.decodeAudioData(this.buf);
            } catch (e) {
                logger.error("Error decoding recording:", e);
                logger.warn("Trying to re-encode to WAV instead...");

                try {
                    // This error handler is largely for Safari, which doesn't support Opus/Ogg very well.
                    const wav = await decodeOgg(fallbackBuf);
                    playable = new Blob([wav]);
                    this.audioBuf = await this.context.decodeAudioData(wav);
                } catch (e) {
                    logger.error("Error decoding recording:", e);
                    throw e;
                }
            }

            // Update the waveform to the real waveform once we have channel data to use. We don't
            // exactly trust the user-provided waveform to be accurate...
            this.resampledWaveform = await PlaybackEncoder.instance.getPlaybackWaveform(
                this.audioBuf.getChannelData(0),
            );

            // The decoded length is known, so the element loads while the clip waits to be played
            this.createElement().src = URL.createObjectURL(playable);
        }

        this.waveformObservable.update(this.resampledWaveform);

        this.clock.durationSeconds = this.audioBuf?.duration ?? this.element!.duration;

        // Signal that we're not decoding anymore. This is done last to ensure the clock is updated for
        // when the downstream callers try to use it.
        this.emit(PlaybackState.Stopped); // signal that we're not decoding anymore
    }

    /**
     * Creates the audio element that plays the clip, at the playback's speed, and has the clock follow it.
     */
    private createElement(): HTMLAudioElement {
        const element = document.createElement("audio");
        element.preload = "auto";
        element.addEventListener("ended", this.onPlaybackEnd);
        element.addEventListener("pause", this.onElementPause);
        element.addEventListener("play", this.onElementPlay);
        this.applyRate(element);
        this.clock.follow(element);
        this.element = element;
        return element;
    }

    private applyRate(element: HTMLAudioElement): void {
        element.preservesPitch = true;
        element.defaultPlaybackRate = this.speed;
        element.playbackRate = this.speed;
    }

    private onPlaybackEnd = (): void => {
        // The next play starts from the beginning, as the clock says once stopped
        if (this.element) {
            this.element.pause();
            this.element.currentTime = 0;
        }
        this.emit(PlaybackState.Stopped);
        this.clock.flagStop();
    };

    /**
     * The element paused by itself or by something other than this class, such as the keyboard's media keys: the
     * interface follows it. It also pauses as the clip ends, which the "ended" event handles.
     */
    private onElementPause = (): void => {
        const element = this.element;
        if (!element?.paused || element.ended || this.state !== PlaybackState.Playing) return;
        this.clock.flagStop();
        this.emit(PlaybackState.Paused);
    };

    /**
     * The element started playing by something other than this class, such as the keyboard's media keys.
     */
    private onElementPlay = (): void => {
        if (this.element?.paused !== false || this.state === PlaybackState.Playing) return;
        this.clock.flagStart();
        this.emit(PlaybackState.Playing);
    };

    public async play(): Promise<void> {
        const element = this.element;
        if (!element) return;

        const playing = element.play();
        this.clock.flagStart();
        this.emit(PlaybackState.Playing);
        try {
            await playing;
        } catch (e) {
            // A pause before playback started interrupts it, which is expected
            if (e instanceof DOMException && e.name === "AbortError") return;
            logger.warn("Unable to play audio:", e);
            if (this.isPlaying) await this.pause();
        }
    }

    public pause(): Promise<void> {
        this.element?.pause();
        this.clock.flagStop();
        this.emit(PlaybackState.Paused);
        return Promise.resolve();
    }

    public stop(): Promise<void> {
        this.onPlaybackEnd();
        return Promise.resolve();
    }

    public async toggle(): Promise<void> {
        if (this.isPlaying) await this.pause();
        else await this.play();
    }

    public async skipTo(timeSeconds: number): Promise<void> {
        timeSeconds = clamp(timeSeconds, 0, this.clock.durationSeconds);
        if (this.element) this.element.currentTime = timeSeconds;
        this.clock.flagSeek();

        // Seeking doesn't start playback: a clip that wasn't playing waits where it was sought to
        if (!this.isPlaying) await this.pause();
    }
}
