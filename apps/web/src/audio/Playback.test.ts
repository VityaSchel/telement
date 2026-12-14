/*
Copyright 2024 New Vector Ltd.
Copyright 2022 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { logger } from "matrix-js-sdk/src/logger";

import { createAudioContext, decodeOgg } from "./compat";
import { Playback, PlaybackState } from "./Playback";
import { UPDATE_EVENT } from "../stores/AsyncStore";

vi.mock("../WorkerManager", () => ({
    WorkerManager: vi.fn(function () {
        return {
            call: vi.fn().mockResolvedValue({ waveform: [0, 0, 1, 1] }),
        };
    }),
}));

vi.mock("./compat", () => ({
    createAudioContext: vi.fn(),
    decodeOgg: vi.fn(),
}));

/**
 * A stand-in for the <audio /> element Playback plays the clip through. Assigning `src` resolves the load the same way
 * the browser does, and listeners registered on it can be fired by hand.
 */
const mockAudioElement = () => {
    const listeners = new Map<string, Set<() => void | Promise<void>>>();
    const el = {
        duration: 42,
        currentTime: 0,
        paused: true,
        ended: false,
        playbackRate: 1,
        defaultPlaybackRate: 1,
        preservesPitch: false,
        preload: "",
        onloadeddata: undefined as undefined | (() => void),
        onerror: undefined as undefined | (() => void),
        play: vi.fn(() => {
            el.paused = false;
            return Promise.resolve();
        }),
        pause: vi.fn(() => {
            el.paused = true;
        }),
        remove: vi.fn(),
        addEventListener: vi.fn((type: string, cb: () => void) => {
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type)!.add(cb);
        }),
        removeEventListener: vi.fn((type: string, cb: () => void) => {
            listeners.get(type)?.delete(cb);
        }),
        listenerCount: (type: string): number => listeners.get(type)?.size ?? 0,
        fire: async (type: string): Promise<void> => {
            for (const cb of listeners.get(type) ?? []) await cb();
        },
    };
    Object.defineProperty(el, "src", {
        set() {
            el.onloadeddata?.();
        },
        get() {
            return "blob:audio";
        },
    });
    return el;
};

describe("Playback", () => {
    const mockAudioContext = { decodeAudioData: vi.fn(), close: vi.fn().mockResolvedValue(undefined) };

    const mockAudioBuffer = {
        duration: 99,
        getChannelData: vi.fn(),
    };

    const mockChannelData = new Float32Array();

    let element: ReturnType<typeof mockAudioElement>;

    beforeEach(() => {
        vi.spyOn(logger, "error").mockRestore();
        mockAudioBuffer.getChannelData.mockClear().mockReturnValue(mockChannelData);
        mockAudioContext.decodeAudioData.mockReset().mockResolvedValue(mockAudioBuffer);
        mockAudioContext.close.mockClear();
        vi.mocked(createAudioContext).mockClear();
        vi.mocked(decodeOgg).mockClear().mockResolvedValue(new ArrayBuffer(1));
        vi.mocked(createAudioContext).mockReturnValue(mockAudioContext as unknown as AudioContext);

        element = mockAudioElement();
        vi.spyOn(document, "createElement").mockReturnValue(element as unknown as HTMLElement);
        global.URL.createObjectURL = vi.fn().mockReturnValue("blob:audio");
        global.URL.revokeObjectURL = vi.fn();
    });

    afterEach(() => {
        vi.mocked(document.createElement).mockRestore();
        vi.useRealTimers();
    });

    it("initialises correctly", () => {
        const buffer = new ArrayBuffer(8);

        const playback = new Playback(buffer);
        playback.clockInfo.durationSeconds = mockAudioBuffer.duration;

        expect(playback.sizeBytes).toEqual(8);
        expect(playback.clockInfo).toBeTruthy();
        expect(playback.liveData).toBe(playback.clockInfo.liveData);
        expect(playback.timeSeconds).toBe(0);
        expect(playback.rate).toBe(1);
        expect(playback.currentState).toEqual(PlaybackState.Decoding);
    });

    it("toggles playback on from stopped state", async () => {
        const buffer = new ArrayBuffer(8);
        const playback = new Playback(buffer);
        await playback.prepare();
        // state is Stopped
        await playback.toggle();

        expect(element.play).toHaveBeenCalled();
        expect(playback.currentState).toEqual(PlaybackState.Playing);
    });

    it("toggles playback to paused from playing state", async () => {
        const buffer = new ArrayBuffer(8);
        const playback = new Playback(buffer);
        await playback.prepare();
        await playback.toggle();
        expect(playback.currentState).toEqual(PlaybackState.Playing);

        await playback.toggle();

        expect(element.pause).toHaveBeenCalled();
        expect(playback.currentState).toEqual(PlaybackState.Paused);
    });

    it("stop playbacks", async () => {
        const buffer = new ArrayBuffer(8);
        const playback = new Playback(buffer);
        await playback.prepare();
        await playback.toggle();
        expect(playback.currentState).toEqual(PlaybackState.Playing);
        element.currentTime = 12;

        await playback.stop();

        expect(element.pause).toHaveBeenCalled();
        expect(playback.currentState).toEqual(PlaybackState.Stopped);
        expect(playback.timeSeconds).toEqual(0);
    });

    it("stop when audio source ended", async () => {
        const buffer = new ArrayBuffer(8);
        const playback = new Playback(buffer);
        await playback.prepare();
        await playback.play();
        element.currentTime = 99;

        // An element that ends pauses, then says it ended
        element.paused = true;
        element.ended = true;
        await element.fire("pause");
        expect(playback.currentState).toEqual(PlaybackState.Playing);
        await element.fire("ended");

        // Playback state should be Stopped
        expect(playback.currentState).toEqual(PlaybackState.Stopped);
        // Clock should be reset to 0
        expect(playback.timeSeconds).toEqual(0);
    });

    it("stays quiet when playback is interrupted by a pause before it started", async () => {
        vi.spyOn(logger, "warn");
        const playback = new Playback(new ArrayBuffer(8));
        await playback.prepare();
        element.play.mockRejectedValueOnce(new DOMException("The play() request was interrupted", "AbortError"));

        await playback.play();

        expect(logger.warn).not.toHaveBeenCalled();
    });

    it("pauses when the browser refuses to play", async () => {
        vi.spyOn(logger, "warn").mockReturnValue(undefined);
        const playback = new Playback(new ArrayBuffer(8));
        await playback.prepare();
        element.play.mockRejectedValueOnce(new DOMException("Not allowed", "NotAllowedError"));

        await playback.play();

        expect(playback.currentState).toEqual(PlaybackState.Paused);
    });

    it("stops the clip without saying it stopped when destroyed, as its views went away rather than it ending", async () => {
        const playback = new Playback(new ArrayBuffer(8));
        await playback.prepare();
        await playback.play();
        element.currentTime = 3;
        const onState = vi.fn();
        const onClock = vi.fn();
        playback.on(UPDATE_EVENT, onState);
        playback.clockInfo.liveData.onUpdate(onClock);

        playback.destroy();

        expect(element.pause).toHaveBeenCalled();
        expect(onState).not.toHaveBeenCalled();
        // Its listeners heard where it got to, as the queue remembers it
        expect(onClock).toHaveBeenCalledWith([3, 99]);
    });

    describe("prepare()", () => {
        it("decodes audio data when not greater than 5mb", async () => {
            const buffer = new ArrayBuffer(8);

            const playback = new Playback(buffer);

            await playback.prepare();

            expect(mockAudioContext.decodeAudioData).toHaveBeenCalledTimes(1);
            expect(mockAudioContext.close).toHaveBeenCalledTimes(1);
            expect(mockAudioBuffer.getChannelData).toHaveBeenCalledWith(0);

            // clock was updated
            expect(playback.clockInfo.durationSeconds).toEqual(mockAudioBuffer.duration);
            expect(playback.durationSeconds).toEqual(mockAudioBuffer.duration);

            expect(playback.currentState).toEqual(PlaybackState.Stopped);
        });

        it("plays the clip's own bytes through an audio element, which decoding doesn't detach", async () => {
            const buffer = new Uint8Array([1, 2, 3, 4]).buffer;
            mockAudioContext.decodeAudioData.mockImplementationOnce((buf: ArrayBuffer) => {
                // The real decodeAudioData detaches the buffer it is handed.
                structuredClone(buf, { transfer: [buf] });
                return Promise.resolve(mockAudioBuffer);
            });

            await new Playback(buffer).prepare();

            expect(document.createElement).toHaveBeenCalledWith("audio");
            const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
            expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([1, 2, 3, 4]);
        });

        it("closes its audio context when neither the clip nor its WAV decodes", async () => {
            // stub logger to keep console clean from expected error
            vi.spyOn(logger, "error").mockReturnValue(undefined);
            vi.spyOn(logger, "warn").mockReturnValue(undefined);
            mockAudioContext.decodeAudioData.mockRejectedValue(new Error("not audio"));
            vi.mocked(decodeOgg).mockRejectedValueOnce(new Error("not ogg"));

            await expect(new Playback(new ArrayBuffer(8)).prepare()).rejects.toThrow("not ogg");

            expect(mockAudioContext.close).toHaveBeenCalledTimes(1);
        });

        it("tries to decode ogg when decodeAudioData fails, and plays the WAV it makes", async () => {
            // stub logger to keep console clean from expected error
            vi.spyOn(logger, "error").mockReturnValue(undefined);
            vi.spyOn(logger, "warn").mockReturnValue(undefined);

            const buffer = new ArrayBuffer(8);
            const decodingError = new Error("test");
            mockAudioContext.decodeAudioData
                .mockRejectedValueOnce(decodingError)
                .mockResolvedValueOnce(mockAudioBuffer);
            vi.mocked(decodeOgg).mockResolvedValueOnce(new Uint8Array([9, 9]).buffer);

            const playback = new Playback(buffer);

            await playback.prepare();

            expect(mockAudioContext.decodeAudioData).toHaveBeenCalledTimes(2);
            expect(decodeOgg).toHaveBeenCalled();
            const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
            expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([9, 9]);

            // clock was updated
            expect(playback.clockInfo.durationSeconds).toEqual(mockAudioBuffer.duration);
            expect(playback.durationSeconds).toEqual(mockAudioBuffer.duration);

            expect(playback.currentState).toEqual(PlaybackState.Stopped);
        });

        it("hands the ogg fallback a buffer which decodeAudioData has not detached", async () => {
            // stub logger to keep console clean from expected error
            vi.spyOn(logger, "error").mockReturnValue(undefined);
            vi.spyOn(logger, "warn").mockReturnValue(undefined);

            const buffer = new ArrayBuffer(8);
            mockAudioContext.decodeAudioData
                .mockImplementationOnce((buf: ArrayBuffer) => {
                    // The real decodeAudioData detaches the buffer it is handed, even when it fails.
                    structuredClone(buf, { transfer: [buf] });
                    return Promise.reject(new Error("test"));
                })
                .mockResolvedValueOnce(mockAudioBuffer);
            // Constructing a view over a detached buffer throws, which is what decodeOgg does first.
            vi.mocked(decodeOgg).mockImplementationOnce(async (audioBuffer: ArrayBuffer) => {
                expect(() => new Uint8Array(audioBuffer)).not.toThrow();
                return new ArrayBuffer(1);
            });

            const playback = new Playback(buffer);

            await playback.prepare();

            expect(decodeOgg).toHaveBeenCalled();
            expect(mockAudioContext.decodeAudioData).toHaveBeenCalledTimes(2);
            expect(playback.currentState).toEqual(PlaybackState.Stopped);
        });

        it("does not try to re-decode audio", async () => {
            const buffer = new ArrayBuffer(8);
            const playback = new Playback(buffer);
            await playback.prepare();
            expect(playback.currentState).toEqual(PlaybackState.Stopped);

            await playback.prepare();

            // only called once in first prepare
            expect(mockAudioContext.decodeAudioData).toHaveBeenCalledTimes(1);
        });

        it("leaves a clip that plays alone when another view of it prepares it again", async () => {
            const playback = new Playback(new ArrayBuffer(8));
            await playback.prepare();
            await playback.play();
            element.currentTime = 3;
            const onState = vi.fn();
            playback.on(UPDATE_EVENT, onState);

            await playback.prepare();

            expect(onState).not.toHaveBeenCalled();
            expect(playback.currentState).toEqual(PlaybackState.Playing);
            expect(element.pause).not.toHaveBeenCalled();
            expect(playback.timeSeconds).toEqual(3);
        });
    });

    describe("speed", () => {
        it("plays at the rate it is given, keeping the clip's pitch", async () => {
            const playback = new Playback(new ArrayBuffer(8));
            playback.rate = 1.5;
            await playback.prepare();

            expect(element).toMatchObject({ playbackRate: 1.5, defaultPlaybackRate: 1.5, preservesPitch: true });

            await playback.play();
            playback.rate = 3;

            expect(playback.rate).toBe(3);
            expect(element).toMatchObject({ playbackRate: 3, defaultPlaybackRate: 3, preservesPitch: true });
            expect(playback.currentState).toEqual(PlaybackState.Playing);
        });

        it("moves its clock with the element, at whatever speed it plays", async () => {
            vi.useFakeTimers();
            const playback = new Playback(new ArrayBuffer(8));
            playback.rate = 2;
            await playback.prepare();
            const updates: number[][] = [];
            playback.liveData.onUpdate((update) => updates.push(update));

            await playback.play();
            // A second of the clip in half a second
            for (const time of [0.2, 0.4, 0.6, 0.8, 1]) {
                element.currentTime = time;
                vi.advanceTimersByTime(100);
            }

            expect(updates).toEqual([
                [0.2, 99],
                [0.4, 99],
                [0.6, 99],
                [0.8, 99],
                [1, 99],
            ]);
            expect(playback.timeSeconds).toBe(1);

            // Paused, it tells where it paused and stops checking
            await playback.pause();
            element.currentTime = 1.4;
            vi.advanceTimersByTime(500);
            expect(updates.at(-1)).toEqual([1, 99]);
        });

        it("seeks the element, staying paused or playing as it was", async () => {
            const playback = new Playback(new ArrayBuffer(8));
            await playback.prepare();
            const updates: number[][] = [];
            playback.liveData.onUpdate((update) => updates.push(update));

            await playback.skipTo(30);
            expect(element.currentTime).toBe(30);
            expect(updates.at(-1)).toEqual([30, 99]);
            expect(playback.currentState).toEqual(PlaybackState.Paused);

            await playback.play();
            await playback.skipTo(150);
            expect(element.currentTime).toBe(99);
            expect(playback.currentState).toEqual(PlaybackState.Playing);
        });
    });

    describe("paused or played by something else, such as the keyboard's media keys", () => {
        it("follows the element", async () => {
            const playback = new Playback(new ArrayBuffer(8));
            await playback.prepare();
            await playback.play();

            element.paused = true;
            await element.fire("pause");
            expect(playback.currentState).toEqual(PlaybackState.Paused);

            element.paused = false;
            await element.fire("play");
            expect(playback.currentState).toEqual(PlaybackState.Playing);
        });

        it("ignores the element's own events for what Playback did", async () => {
            const playback = new Playback(new ArrayBuffer(8));
            await playback.prepare();
            const states: PlaybackState[] = [];
            playback.on(UPDATE_EVENT, (state) => states.push(state));

            // The events of a play and a pause right after it arrive once both happened
            await playback.play();
            await playback.pause();
            await element.fire("play");
            await element.fire("pause");

            expect(states).toEqual([PlaybackState.Playing, PlaybackState.Paused]);
        });
    });

    describe("audio larger than 5mb", () => {
        // Anything over 5mb is only played through the <audio /> element, without decoding it
        const largeBuffer = (): ArrayBuffer => new ArrayBuffer(5 * 1024 * 1024 + 1);

        it("takes its length from the element", async () => {
            const playback = new Playback(largeBuffer());
            await playback.prepare();

            expect(createAudioContext).not.toHaveBeenCalled();
            expect(mockAudioContext.decodeAudioData).not.toHaveBeenCalled();
            expect(playback.durationSeconds).toBe(42);
        });

        it("stops when the media element ends", async () => {
            const playback = new Playback(largeBuffer());
            await playback.prepare();
            await playback.play();
            expect(playback.currentState).toEqual(PlaybackState.Playing);

            await element.fire("ended");

            expect(playback.currentState).toEqual(PlaybackState.Stopped);
            expect(playback.timeSeconds).toEqual(0);
        });

        it("stops listening to the media element once destroyed", async () => {
            const playback = new Playback(largeBuffer());
            await playback.prepare();
            await playback.play();
            expect(element.listenerCount("ended")).toEqual(1);

            playback.destroy();

            expect(element.listenerCount("ended")).toEqual(0);
            expect(element.listenerCount("pause")).toEqual(0);
            expect(element.listenerCount("play")).toEqual(0);
            expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:audio");
        });
    });
});
