/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, describe, expect, it, vi } from "vitest";

import { VIDEO_NOTE_SIZE, VideoNoteRecorder, VideoNoteRecorderEvent } from "./VideoNoteRecorder";

// The settings behind the device choice need the whole app; the fake devices are the defaults
vi.mock("../../MediaDeviceHandler", () => ({
    default: {
        getVideoInput: () => "default",
        getAudioInput: () => "default",
        getAudioAutoGainControl: () => true,
        getAudioEchoCancellation: () => true,
        getAudioNoiseSuppression: () => true,
    },
}));

// Element's blurhash worker isn't bundled for these tests; the recorder only passes on what it says
vi.mock("../../BlurhashEncoder", () => ({
    BlurhashEncoder: { instance: { getBlurhash: async () => "LEHV6nWB2yk8pyo0adR*.7kCMdnj" } },
}));

/** Loads a video into an element and waits until its length is known. */
async function loadVideo(blob: Blob): Promise<HTMLVideoElement> {
    const video = document.createElement("video");
    video.muted = true;
    video.preload = "auto";
    const loaded = new Promise<void>((resolve, reject) => {
        video.addEventListener("loadeddata", () => resolve(), { once: true });
        video.addEventListener("error", () => reject(video.error), { once: true });
    });
    video.src = URL.createObjectURL(blob);
    await loaded;
    return video;
}

function seek(video: HTMLVideoElement, seconds: number): Promise<void> {
    return new Promise((resolve) => {
        video.addEventListener("seeked", () => resolve(), { once: true });
        video.currentTime = seconds;
    });
}

function wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The bytes of a JPEG file's frame header: its width and height. */
async function jpegSize(blob: Blob): Promise<{ width: number; height: number }> {
    const bitmap = await createImageBitmap(blob);
    return { width: bitmap.width, height: bitmap.height };
}

describe("VideoNoteRecorder with Chromium's fake camera", () => {
    let recorder: VideoNoteRecorder | null = null;

    afterEach(() => {
        recorder?.cancel();
        recorder = null;
    });

    it("records a square H.264 MP4 note that plays with its length and seeks", async () => {
        recorder = new VideoNoteRecorder();
        let startedAfterFrames = false;
        recorder.on(VideoNoteRecorderEvent.Started, () => {
            startedAfterFrames = recorder!.previewStream !== null;
        });
        await recorder.start();
        expect(startedAfterFrames).toBe(true);
        expect(recorder.isRecording).toBe(true);
        const [previewTrack] = recorder.previewStream!.getVideoTracks();
        expect(previewTrack.getSettings()).toMatchObject({ width: VIDEO_NOTE_SIZE, height: VIDEO_NOTE_SIZE });

        await wait(2000);
        const recording = await recorder.stop();

        expect(recording).not.toBeNull();
        expect(recording!.mimetype).toBe("video/mp4");
        expect(recording!.video.type).toBe("video/mp4");
        expect(recording!.durationMs).toBeGreaterThan(1700);
        expect(recording!.durationMs).toBeLessThan(2600);
        expect(await jpegSize(recording!.thumbnail)).toEqual({ width: VIDEO_NOTE_SIZE, height: VIDEO_NOTE_SIZE });
        expect(recording!.blurhash).toMatch(/^[0-9A-Za-z#$%*+,.:;=?@[\]^_{|}~-]{6,}$/);

        const header = new Uint8Array(await recording!.video.slice(0, 64).arrayBuffer());
        expect(String.fromCharCode(...header.slice(4, 8))).toBe("ftyp");

        const video = await loadVideo(recording!.video);
        expect(video.videoWidth).toBe(VIDEO_NOTE_SIZE);
        expect(video.videoHeight).toBe(VIDEO_NOTE_SIZE);
        expect(Math.abs(video.duration * 1000 - recording!.durationMs)).toBeLessThan(150);
        expect(video.seekable.end(video.seekable.length - 1)).toBeCloseTo(video.duration, 1);
        await seek(video, 1.2);
        expect(video.currentTime).toBeCloseTo(1.2, 1);
        URL.revokeObjectURL(video.src);
    });

    it("releases the camera and microphone when it stops", async () => {
        recorder = new VideoNoteRecorder();
        await recorder.start();
        const [previewTrack] = recorder.previewStream!.getVideoTracks();
        await wait(700);
        await recorder.stop();
        expect(previewTrack.readyState).toBe("ended");
        expect(recorder.isRecording).toBe(false);
    });

    it("throws away a recording shorter than half a second", async () => {
        recorder = new VideoNoteRecorder();
        await recorder.start();
        await wait(100);
        await expect(recorder.stop()).resolves.toBeNull();
    });

    it("hears the microphone", async () => {
        recorder = new VideoNoteRecorder();
        await recorder.start();
        await wait(500);
        // Chromium's fake microphone beeps; sample the level for a while to catch a beep.
        let loudest = 0;
        for (let i = 0; i < 20; i++) {
            loudest = Math.max(loudest, recorder.level);
            await wait(50);
        }
        expect(loudest).toBeGreaterThan(0);
    });
});
