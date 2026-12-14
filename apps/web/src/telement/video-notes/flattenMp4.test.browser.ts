/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import { flattenMp4 } from "./flattenMp4";

const RECORDED_SECONDS = 2;
const SEEK_TO = 1.5;

/** A recording as MediaRecorder gives it, and how long it recorded for. */
interface Recording {
    data: Uint8Array<ArrayBuffer>;
    seconds: number;
}

/** What a muted video element makes of a video: its length, what it can seek, and a seek to `SEEK_TO`. */
interface Playback {
    duration: number;
    seekable: [number, number][];
    seekedTo: number;
    /** The color in the middle of the frame shown after the seek. */
    middle: number[];
}

/**
 * Records a canvas with a ball going round on a blue gradient and a 440 Hz tone, as the recorder of video notes does:
 * a canvas stream at 30 frames a second and an audio track, with a key frame every second.
 */
async function record(mimeType: string): Promise<Recording> {
    const canvas = Object.assign(document.createElement("canvas"), { width: 512, height: 512 });
    const context = canvas.getContext("2d")!;
    let frame = 0;
    const draw = (): void => {
        const gradient = context.createLinearGradient(0, 0, 512, 512);
        gradient.addColorStop(0, "#2a6fdb");
        gradient.addColorStop(1, "#9ad0ff");
        context.fillStyle = gradient;
        context.fillRect(0, 0, 512, 512);
        const angle = (frame++ / 30) * Math.PI;
        context.fillStyle = "#ffcc33";
        context.beginPath();
        context.arc(256 + Math.cos(angle) * 160, 256 + Math.sin(angle) * 160, 60, 0, Math.PI * 2);
        context.fill();
    };
    draw();
    const timer = setInterval(draw, 1000 / 30);

    // The audio context starts suspended until the page has been clicked
    await userEvent.click(document.body);
    const audio = new AudioContext({ sampleRate: 48_000 });
    await audio.resume();
    const oscillator = new OscillatorNode(audio, { frequency: 440 });
    // Mono, as a microphone records
    const destination = new MediaStreamAudioDestinationNode(audio, { channelCount: 1 });
    oscillator.connect(new GainNode(audio, { gain: 0.2 })).connect(destination);
    oscillator.start();

    const stream = new MediaStream([
        ...canvas.captureStream(30).getVideoTracks(),
        ...destination.stream.getAudioTracks(),
    ]);
    const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 300_000,
        // Chromium's headless shell never finishes an AAC recording at 32 kbps
        audioBitsPerSecond: 64_000,
        videoKeyFrameIntervalDuration: 1000,
    } as MediaRecorderOptions);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    const stopped = new Promise((resolve) => (recorder.onstop = resolve));
    recorder.start();
    const started = performance.now();
    await new Promise((resolve) => setTimeout(resolve, RECORDED_SECONDS * 1000));
    recorder.stop();
    const seconds = (performance.now() - started) / 1000;
    await stopped;
    clearInterval(timer);
    stream.getTracks().forEach((track) => track.stop());
    await audio.close();
    return { data: new Uint8Array(await new Blob(chunks).arrayBuffer()), seconds };
}

function on(target: EventTarget, type: string): Promise<void> {
    return new Promise((resolve, reject) => {
        target.addEventListener(type, () => resolve(), { once: true });
        target.addEventListener("error", () => reject(new Error(`The video doesn't play`)), { once: true });
    });
}

async function play(data: Uint8Array<ArrayBuffer>): Promise<Playback> {
    const url = URL.createObjectURL(new Blob([data], { type: "video/mp4" }));
    const video = Object.assign(document.createElement("video"), { muted: true, preload: "auto", src: url });
    try {
        await on(video, "loadedmetadata");
        const seekable = Array.from({ length: video.seekable.length }, (_, index): [number, number] => [
            video.seekable.start(index),
            video.seekable.end(index),
        ]);
        const seeked = on(video, "seeked");
        video.currentTime = SEEK_TO;
        await seeked;
        if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) await on(video, "loadeddata");
        const canvas = Object.assign(document.createElement("canvas"), { width: video.videoWidth, height: 1 });
        const context = canvas.getContext("2d")!;
        context.drawImage(video, 0, -video.videoHeight / 2);
        const middle = Array.from(context.getImageData(canvas.width / 2, 0, 1, 1).data);
        return { duration: video.duration, seekable, seekedTo: video.currentTime, middle };
    } finally {
        URL.revokeObjectURL(url);
    }
}

function topLevelBoxes(data: Uint8Array): string[] {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const types: string[] = [];
    for (let position = 0; position < data.length; position += view.getUint32(position)) {
        types.push(String.fromCharCode(...data.subarray(position + 4, position + 8)));
    }
    return types;
}

/** Plays a flat file and expects it to last as long as it says, seek anywhere and show the gradient where it lands. */
async function expectPlayable(data: Uint8Array<ArrayBuffer>, durationMs: number): Promise<void> {
    const playback = await play(data);
    expect(playback.duration).toBeCloseTo(durationMs / 1000, 2);
    expect(playback.seekable).toEqual([[0, playback.duration]]);
    expect(Math.abs(playback.seekedTo - SEEK_TO)).toBeLessThan(0.1);
    // Blue from the gradient: wherever the ball is, it isn't in the middle
    const [red, green, blue, alpha] = playback.middle;
    expect(alpha).toBe(255);
    expect(blue).toBeGreaterThan(red + 60);
    expect(blue).toBeGreaterThan(green);
}

describe("flattenMp4", () => {
    it.each([
        ["H.264 and AAC", "video/mp4;codecs=avc1.42E01E,mp4a.40.2"],
        ["H.264 and Opus", "video/mp4;codecs=avc1.42E01E,opus"],
    ])(
        "flattens a recording of %s into a file that plays for as long as it was recorded and seeks",
        async (_, mimeType) => {
            const recording = await record(mimeType);
            expect(topLevelBoxes(recording.data)).toContain("moof");

            const { data, durationMs } = flattenMp4(recording.data);
            expect(topLevelBoxes(data)).toEqual(["ftyp", "moov", "mdat"]);
            expect(Math.abs(durationMs / 1000 - recording.seconds)).toBeLessThan(0.15);
            await expectPlayable(data, durationMs);
        },
        30_000,
    );

    it.each(["chromium-avc1-aac.mp4", "chromium-avc1-opus.mp4"])(
        "flattens the recording %s into a file that plays and seeks",
        async (name) => {
            const response = await fetch(new URL(`../../../test/unit-tests/video-notes/${name}`, import.meta.url));
            const { data, durationMs } = flattenMp4(new Uint8Array(await response.arrayBuffer()));
            // Recorded for 2 seconds
            expect(Math.abs(durationMs - 2000)).toBeLessThan(150);
            await expectPlayable(data, durationMs);
        },
        30_000,
    );
});
