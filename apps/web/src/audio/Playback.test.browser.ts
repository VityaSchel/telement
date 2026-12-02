/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";

import type { Playback as PlaybackClass, PlaybackState as PlaybackStates } from "./Playback";

// Element's waveform worker and Ogg decoder aren't bundled for these tests; the clips here are WAV files, whose
// waveform doesn't matter
vi.mock("../PlaybackEncoder", () => ({
    PlaybackEncoder: { instance: { getPlaybackWaveform: async (): Promise<number[]> => [0.5] } },
}));
vi.mock("./compat", () => ({
    createAudioContext: (): AudioContext => new AudioContext(),
    decodeOgg: (): Promise<ArrayBuffer> => Promise.reject(new Error("Only WAV files here")),
}));

const SAMPLE_RATE = 48000;
const TONE_HZ = 440;

let Playback: typeof PlaybackClass;
let PlaybackState: typeof PlaybackStates;
type Playback = PlaybackClass;

/** A 16-bit mono WAV file of a steady tone, which a voice message could be. */
function toneWav(seconds: number): ArrayBuffer {
    const samples = Math.round(seconds * SAMPLE_RATE);
    const buffer = new ArrayBuffer(44 + samples * 2);
    const view = new DataView(buffer);
    const text = (offset: number, value: string): void =>
        [...value].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));
    text(0, "RIFF");
    view.setUint32(4, 36 + samples * 2, true);
    text(8, "WAVE");
    text(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, SAMPLE_RATE, true);
    view.setUint32(28, SAMPLE_RATE * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    text(36, "data");
    view.setUint32(40, samples * 2, true);
    for (let i = 0; i < samples; i++) {
        view.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * TONE_HZ * i) / SAMPLE_RATE) * 0.3 * 32767), true);
    }
    return buffer;
}

function wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Waits until the clip has played a little, past the element's start. */
async function waitForStart(playback: Playback): Promise<void> {
    await vi.waitFor(() => expect(playback.timeSeconds).toBeGreaterThan(0.2), { timeout: 10_000, interval: 20 });
}

/** How many seconds of the clip the clock moves on in each second, over a second of playback. */
async function measureSpeed(playback: Playback): Promise<number> {
    await waitForStart(playback);
    const clipStart = playback.timeSeconds;
    const wallStart = performance.now();
    await wait(1000);
    return (playback.timeSeconds - clipStart) / ((performance.now() - wallStart) / 1000);
}

/** The frequency that sounds loudest in what the element plays. */
async function loudestFrequency(element: HTMLAudioElement): Promise<number> {
    const context = new AudioContext({ sampleRate: SAMPLE_RATE });
    try {
        await context.resume();
        const analyser = context.createAnalyser();
        analyser.fftSize = 8192;
        context
            .createMediaStreamSource((element as HTMLMediaElement & { captureStream(): MediaStream }).captureStream())
            .connect(analyser);
        const spectrum = new Float32Array(analyser.frequencyBinCount);
        let loudest = 0;
        await vi.waitFor(
            () => {
                analyser.getFloatFrequencyData(spectrum);
                const peak = spectrum.indexOf(Math.max(...spectrum));
                loudest = (peak * SAMPLE_RATE) / analyser.fftSize;
                expect(Math.max(...spectrum)).toBeGreaterThan(-60);
            },
            { timeout: 5_000, interval: 50 },
        );
        return loudest;
    } finally {
        await context.close();
    }
}

describe("Playback in a browser", () => {
    const playbacks: Playback[] = [];

    beforeAll(async () => {
        // The shared components' emoji dependency reads Node's `process`, which only the package's own tests polyfill
        Object.assign(globalThis, { process: { env: {} } });
        ({ Playback, PlaybackState } = await import("./Playback"));
        // A click lets the page play sound without one for each clip, as the user's click on play does in the app
        await userEvent.click(document.body);
    });

    function createPlayback(seconds: number): Playback {
        const playback = new Playback(toneWav(seconds));
        playbacks.push(playback);
        return playback;
    }

    afterEach(() => {
        playbacks.splice(0).forEach((playback) => playback.destroy());
        vi.restoreAllMocks();
    });

    it("plays at its own speed by default", async () => {
        const playback = createPlayback(6);
        await playback.prepare();
        await playback.play();

        expect(playback.currentState).toBe(PlaybackState.Playing);
        expect(await measureSpeed(playback)).toBeCloseTo(1, 0);
    });

    it("plays a voice message at 2× twice as fast, its clock, progress and seek bar too, keeping its pitch", async () => {
        const createElement = vi.spyOn(document, "createElement");
        const playback = createPlayback(8);
        playback.rate = 2;
        await playback.prepare();
        const updates: Array<{ time: number; at: number }> = [];
        playback.liveData.onUpdate(([time]) => updates.push({ time, at: performance.now() }));
        await playback.play();

        const speed = await measureSpeed(playback);
        expect(speed).toBeGreaterThan(1.7);
        expect(speed).toBeLessThan(2.3);

        // The clock's updates, which the progress, the seek bar and the time shown follow, move as fast
        const moving = updates.filter(({ time }) => time > 0.2);
        const first = moving[0];
        const last = moving.at(-1)!;
        expect((last.time - first.time) / ((last.at - first.at) / 1000)).toBeGreaterThan(1.7);

        // The browser is asked to keep the pitch, and does: the tone stays at 440 Hz rather than an octave higher
        const element = createElement.mock.results
            .map(({ value }) => value)
            .find((value): value is HTMLAudioElement => value instanceof HTMLAudioElement)!;
        expect(element.preservesPitch).toBe(true);
        expect(element.playbackRate).toBe(2);
        expect(Math.abs((await loudestFrequency(element)) - TONE_HZ)).toBeLessThan(25);
    });

    it("changes speed while it plays, from where it is", async () => {
        const playback = createPlayback(10);
        await playback.prepare();
        await playback.play();
        await waitForStart(playback);
        const before = playback.timeSeconds;

        playback.rate = 3;

        expect(playback.timeSeconds).toBeGreaterThanOrEqual(before);
        expect(playback.timeSeconds).toBeLessThan(before + 0.5);
        expect(await measureSpeed(playback)).toBeGreaterThan(2.5);
    });

    it("seeks at 2× from where it was sought to, and ends stopped at the start", async () => {
        const playback = createPlayback(3);
        playback.rate = 2;
        await playback.prepare();

        await playback.skipTo(2);
        expect(playback.currentState).toBe(PlaybackState.Paused);
        expect(playback.timeSeconds).toBe(2);
        await playback.play();

        await vi.waitFor(() => expect(playback.currentState).toBe(PlaybackState.Stopped), { timeout: 5_000 });
        expect(playback.timeSeconds).toBe(0);
    });
});
