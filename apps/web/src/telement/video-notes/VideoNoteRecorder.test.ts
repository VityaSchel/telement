/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import MediaDeviceHandler from "../../MediaDeviceHandler";
import { BlurhashEncoder } from "../../BlurhashEncoder";
import {
    chooseVideoNoteMimeType,
    fillAroundCircle,
    VIDEO_NOTE_MAX_SECONDS,
    VIDEO_NOTE_SIZE,
    VideoNoteRecorder,
    VideoNoteRecorderError,
    VideoNoteRecorderEvent,
} from "./VideoNoteRecorder";
import { flattenMp4 } from "./flattenMp4";

vi.mock("./flattenMp4", () => ({
    flattenMp4: vi.fn((input: Uint8Array) => ({ data: input, durationMs: 4321 })),
}));

interface FakeTrack extends EventTarget {
    kind: string;
    stop: ReturnType<typeof vi.fn>;
}

function makeTrack(kind: string): FakeTrack {
    return Object.assign(new EventTarget(), { kind, stop: vi.fn() });
}

class FakeMediaStream {
    public constructor(private readonly tracks: FakeTrack[] = []) {}
    public getTracks = (): FakeTrack[] => this.tracks;
    public getAudioTracks = (): FakeTrack[] => this.tracks.filter((track) => track.kind === "audio");
    public getVideoTracks = (): FakeTrack[] => this.tracks.filter((track) => track.kind === "video");
}

/** A 2D context that notes the order in which it is asked to draw. */
function makeContext(drawImage: ReturnType<typeof vi.fn> = vi.fn()): {
    context: CanvasRenderingContext2D;
    calls: string[];
} {
    const calls: string[] = [];
    const note = (name: string) => vi.fn(() => void calls.push(name));
    const context = {
        save: note("save"),
        fillRect: note("fillRect"),
        beginPath: note("beginPath"),
        arc: note("arc"),
        clip: note("clip"),
        drawImage: drawImage.mockImplementation(() => void calls.push("drawImage")),
        restore: note("restore"),
        getImageData: vi.fn(() => ({ width: 32, height: 32, data: new Uint8ClampedArray(32 * 32 * 4) })),
    };
    return { context: context as unknown as CanvasRenderingContext2D, calls };
}

let supportedTypes: string[];
let recorders: FakeMediaRecorder[];

class FakeMediaRecorder extends EventTarget {
    public static isTypeSupported = (type: string): boolean => supportedTypes.includes(type);
    public state: RecordingState = "inactive";

    public constructor(
        public readonly stream: FakeMediaStream,
        public readonly options: MediaRecorderOptions & { videoKeyFrameIntervalDuration?: number },
    ) {
        super();
        recorders.push(this);
    }

    public start(): void {
        this.state = "recording";
    }

    public stop(): void {
        this.state = "inactive";
        queueMicrotask(() => {
            this.dispatchEvent(Object.assign(new Event("dataavailable"), { data: new Blob(["fragmented mp4"]) }));
            this.dispatchEvent(new Event("stop"));
        });
    }
}

class FakeAudioContext {
    public createAnalyser = (): object => ({
        fftSize: 0,
        getFloatTimeDomainData: (data: Float32Array) => data.fill(0.1),
    });
    public createMediaStreamSource = (): object => ({ connect: vi.fn() });
    public close = vi.fn().mockResolvedValue(undefined);
}

describe("VideoNoteRecorder", () => {
    const srcObjectDescriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "srcObject");
    let cameraVideo: FakeTrack;
    let cameraAudio: FakeTrack;
    let canvasTrack: FakeTrack;
    let getUserMedia: ReturnType<typeof vi.fn>;

    /** Starts a recorder, letting the camera warm up. */
    async function startRecorder(recorder = new VideoNoteRecorder()): Promise<VideoNoteRecorder> {
        const started = recorder.start();
        for (let step = 0; step < 100 && !recorder.isRecording; step++) await vi.advanceTimersByTimeAsync(10);
        await started;
        return recorder;
    }

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
        supportedTypes = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1.42E01E,opus"];
        recorders = [];
        cameraVideo = makeTrack("video");
        cameraAudio = makeTrack("audio");
        canvasTrack = makeTrack("video");
        HTMLCanvasElement.prototype.captureStream = vi.fn(
            () => new FakeMediaStream([canvasTrack]) as unknown as MediaStream,
        );
        getUserMedia = vi.fn().mockResolvedValue(new FakeMediaStream([cameraVideo, cameraAudio]));

        vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
        vi.stubGlobal("MediaStream", FakeMediaStream);
        vi.stubGlobal("AudioContext", FakeAudioContext);
        Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });

        vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
        // happy-dom only accepts its own MediaStream class here.
        Object.defineProperty(HTMLMediaElement.prototype, "srcObject", { set: vi.fn(), configurable: true });
        Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { value: 640, configurable: true });
        Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { value: 480, configurable: true });
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(makeContext().context);
        vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) =>
            callback(new Blob(["thumbnail"], { type: "image/jpeg" })),
        );
        vi.spyOn(BlurhashEncoder.instance, "getBlurhash").mockResolvedValue("LEHV6nWB2yk8pyo0adR*.7kCMdnj");

        vi.spyOn(MediaDeviceHandler, "getVideoInput").mockReturnValue("camera-1");
        vi.spyOn(MediaDeviceHandler, "getAudioInput").mockReturnValue("default");
        vi.spyOn(MediaDeviceHandler, "getAudioAutoGainControl").mockReturnValue(true);
        vi.spyOn(MediaDeviceHandler, "getAudioEchoCancellation").mockReturnValue(true);
        vi.spyOn(MediaDeviceHandler, "getAudioNoiseSuppression").mockReturnValue(false);
    });

    afterEach(() => {
        if (srcObjectDescriptor) Object.defineProperty(HTMLMediaElement.prototype, "srcObject", srcObjectDescriptor);
        Reflect.deleteProperty(HTMLVideoElement.prototype, "videoWidth");
        Reflect.deleteProperty(HTMLVideoElement.prototype, "videoHeight");
        Reflect.deleteProperty(navigator, "mediaDevices");
        Reflect.deleteProperty(HTMLCanvasElement.prototype, "captureStream");
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    describe("chooseVideoNoteMimeType", () => {
        it("prefers H.264 with AAC in MP4", () => {
            expect(chooseVideoNoteMimeType()).toBe("video/mp4;codecs=avc1.42E01E,mp4a.40.2");
        });

        it("falls back to H.264 with Opus in MP4 where there is no AAC encoder", () => {
            supportedTypes = ["video/mp4;codecs=avc1.42E01E,opus", "video/webm;codecs=vp9,opus"];
            expect(chooseVideoNoteMimeType()).toBe("video/mp4;codecs=avc1.42E01E,opus");
        });

        it("never records WebM", () => {
            supportedTypes = ["video/webm;codecs=vp9,opus", "video/webm", "video/mp4"];
            expect(chooseVideoNoteMimeType()).toBeUndefined();
        });

        it("is undefined without MediaRecorder", () => {
            vi.stubGlobal("MediaRecorder", undefined);
            expect(chooseVideoNoteMimeType()).toBeUndefined();
        });
    });

    it("asks for the chosen devices, cropped to a square by the browser", async () => {
        await startRecorder();

        expect(getUserMedia).toHaveBeenCalledWith({
            video: {
                deviceId: { exact: "camera-1" },
                width: { ideal: VIDEO_NOTE_SIZE },
                height: { ideal: VIDEO_NOTE_SIZE },
                aspectRatio: { ideal: 1 },
                frameRate: { ideal: 30 },
                resizeMode: { ideal: "crop-and-scale" },
            },
            audio: {
                autoGainControl: { ideal: true },
                echoCancellation: { ideal: true },
                noiseSuppression: { ideal: false },
            },
        });
    });

    it("records the square picture and the microphone with a keyframe every second", async () => {
        const recorder = await startRecorder();

        expect(recorders).toHaveLength(1);
        expect(recorders[0].options).toEqual({
            mimeType: "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
            videoBitsPerSecond: 1_000_000,
            audioBitsPerSecond: 64_000,
            videoKeyFrameIntervalDuration: 1000,
        });
        expect(recorders[0].stream.getTracks()).toEqual([canvasTrack, cameraAudio]);
        expect(recorder.previewStream!.getVideoTracks()).toEqual([canvasTrack]);
        expect(recorder.isRecording).toBe(true);
    });

    describe("with Chromium's breakout box", () => {
        let frames: ReadableStreamDefaultController<object>;
        let written: object[];
        let generatorTrack: FakeTrack;
        let drawImage: ReturnType<typeof vi.fn>;
        let context: ReturnType<typeof makeContext>;

        beforeEach(() => {
            written = [];
            drawImage = vi.fn();
            context = makeContext(drawImage);
            generatorTrack = makeTrack("video");
            vi.stubGlobal(
                "MediaStreamTrackProcessor",
                class {
                    public readable = new ReadableStream({ start: (controller) => (frames = controller) });
                },
            );
            vi.stubGlobal("MediaStreamTrackGenerator", function () {
                return Object.assign(generatorTrack, {
                    writable: new WritableStream({ write: (frame) => void written.push(frame) }),
                });
            });
            vi.stubGlobal(
                "OffscreenCanvas",
                class {
                    public getContext = (): object => context.context;
                },
            );
            vi.stubGlobal(
                "VideoFrame",
                class {
                    public constructor(
                        public readonly source: object,
                        public readonly init: { timestamp: number },
                    ) {}
                },
            );
        });

        function cameraFrame(timestamp: number): { close: ReturnType<typeof vi.fn> } & Record<string, unknown> {
            return { displayWidth: 640, displayHeight: 480, timestamp, close: vi.fn() };
        }

        it("scales the circle of each camera frame into the recorded track, even in a hidden window", async () => {
            const recorder = new VideoNoteRecorder();
            const started = recorder.start();
            await vi.advanceTimersByTimeAsync(0);
            const first = cameraFrame(1000);
            for (let index = 0; index < 10; index++) frames.enqueue(index === 0 ? first : cameraFrame(index));
            await vi.advanceTimersByTimeAsync(0);
            await started;

            expect(recorders[0].stream.getTracks()).toEqual([generatorTrack, cameraAudio]);
            expect(recorder.previewStream!.getVideoTracks()).toEqual([generatorTrack]);
            expect(drawImage).toHaveBeenCalledWith(first, 80, 0, 480, 480, 0, 0, VIDEO_NOTE_SIZE, VIDEO_NOTE_SIZE);
            // Black first, and only the circle over it: what is around the circle is never drawn
            expect(context.calls.slice(0, 7)).toEqual([
                "save",
                "fillRect",
                "beginPath",
                "arc",
                "clip",
                "drawImage",
                "restore",
            ]);
            expect(context.context.arc).toHaveBeenCalledWith(256, 256, 256, 0, 2 * Math.PI);
            expect(first.close).toHaveBeenCalled();
            expect(written).toHaveLength(10);
            expect(written[0]).toMatchObject({ init: { timestamp: 1000 } });
            // Ten frames warm the camera up, without waiting for the timeout
            expect(recorder.isRecording).toBe(true);
        });
    });

    it("starts the clock once the camera has warmed up", async () => {
        const recorder = new VideoNoteRecorder();
        const onStarted = vi.fn();
        recorder.on(VideoNoteRecorderEvent.Started, onStarted);
        const started = recorder.start();
        await vi.advanceTimersByTimeAsync(100);
        expect(onStarted).not.toHaveBeenCalled();
        expect(recorder.elapsedSeconds).toBe(0);

        await vi.advanceTimersByTimeAsync(900);
        await started;
        expect(onStarted).toHaveBeenCalledTimes(1);
        const atStart = recorder.elapsedSeconds;
        await vi.advanceTimersByTimeAsync(2500);
        expect(recorder.elapsedSeconds - atStart).toBeCloseTo(2.5, 5);
    });

    it("returns a flat MP4 with the length from its samples, a thumbnail and a blurhash", async () => {
        const recorder = await startRecorder();
        await vi.advanceTimersByTimeAsync(4000);

        const recording = await recorder.stop();

        expect(flattenMp4).toHaveBeenCalledTimes(1);
        expect(recording).toEqual({
            video: expect.any(Blob),
            thumbnail: expect.any(Blob),
            blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
            durationMs: 4321,
        });
        expect(recording!.video.type).toBe("video/mp4");
        expect(cameraVideo.stop).toHaveBeenCalled();
        expect(cameraAudio.stop).toHaveBeenCalled();
        await expect(recorder.stop()).resolves.toBe(recording);
    });

    it("gives up and releases the devices when the encoder never stops", async () => {
        const recorder = await startRecorder();
        vi.spyOn(recorders[0], "stop").mockImplementation(() => {
            recorders[0].state = "inactive";
        });

        await Promise.all([
            expect(recorder.stop()).rejects.toMatchObject({ reason: "failed" }),
            vi.advanceTimersByTimeAsync(5000),
        ]);

        expect(cameraVideo.stop).toHaveBeenCalled();
        expect(cameraAudio.stop).toHaveBeenCalled();
    });

    it("makes the blurhash of the circle alone, its black surroundings painted in its average color", () => {
        const size = 32;
        const data = new Uint8ClampedArray(size * size * 4);
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const inside = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) < size / 2;
                data.set(inside ? [200, 100, 50, 255] : [0, 0, 0, 255], (y * size + x) * 4);
            }
        }

        fillAroundCircle({ width: size, height: size, data } as unknown as ImageData);

        expect(new Set(Array.from({ length: size * size }, (_, i) => data.slice(i * 4, i * 4 + 4).join()))).toEqual(
            new Set(["200,100,50,255"]),
        );
    });

    it("sends no blurhash when it can't make one", async () => {
        vi.mocked(BlurhashEncoder.instance.getBlurhash).mockRejectedValue(new Error("no worker"));
        const recorder = await startRecorder();
        await vi.advanceTimersByTimeAsync(1000);

        const recording = await recorder.stop();

        expect(recording!.blurhash).toBeUndefined();
    });

    it("throws away a recording shorter than half a second", async () => {
        const recorder = await startRecorder();
        await vi.advanceTimersByTimeAsync(400);

        await expect(recorder.stop()).resolves.toBeNull();
        expect(flattenMp4).not.toHaveBeenCalled();
    });

    it("stops by itself at the limit and keeps the recording", async () => {
        const recorder = await startRecorder();
        const onLimit = vi.fn();
        recorder.on(VideoNoteRecorderEvent.LimitReached, onLimit);

        await vi.advanceTimersByTimeAsync(VIDEO_NOTE_MAX_SECONDS * 1000);

        expect(onLimit).toHaveBeenCalledTimes(1);
        expect(recorders[0].state).toBe("inactive");
        expect(recorder.elapsedSeconds).toBe(VIDEO_NOTE_MAX_SECONDS);
        await expect(recorder.stop()).resolves.toMatchObject({ durationMs: 4321 });
    });

    it("reports the microphone's level", async () => {
        const recorder = await startRecorder();
        expect(recorder.level).toBeCloseTo(0.4, 5);
    });

    it("stops and says so when the camera goes away", async () => {
        const recorder = await startRecorder();
        const onFailed = vi.fn();
        recorder.on(VideoNoteRecorderEvent.Failed, onFailed);

        cameraVideo.dispatchEvent(new Event("ended"));

        expect(onFailed).toHaveBeenCalledTimes(1);
        await expect(recorder.stop()).resolves.toBeNull();
    });

    it("cancels and releases the devices", async () => {
        const recorder = await startRecorder();

        recorder.cancel();

        expect(cameraVideo.stop).toHaveBeenCalled();
        expect(cameraAudio.stop).toHaveBeenCalled();
        await expect(recorder.stop()).resolves.toBeNull();
    });

    it("releases the devices when cancelled while they open", async () => {
        let grant!: (stream: FakeMediaStream) => void;
        getUserMedia.mockReturnValue(new Promise((resolve) => (grant = resolve)));
        const recorder = new VideoNoteRecorder();
        const started = recorder.start();

        recorder.cancel();
        grant(new FakeMediaStream([cameraVideo, cameraAudio]));
        await started;

        expect(cameraVideo.stop).toHaveBeenCalled();
        expect(recorders).toHaveLength(0);
    });

    it.each([
        ["NotAllowedError", "permission-denied"],
        ["SecurityError", "permission-denied"],
        ["NotFoundError", "no-device"],
        ["OverconstrainedError", "no-device"],
        ["NotReadableError", "failed"],
    ])("explains a %s as %s", async (name, reason) => {
        getUserMedia.mockRejectedValue(new DOMException("nope", name));

        await expect(new VideoNoteRecorder().start()).rejects.toMatchObject({ reason });
    });

    it("can't record without an MP4 format", async () => {
        supportedTypes = ["video/webm"];

        await expect(new VideoNoteRecorder().start()).rejects.toEqual(new VideoNoteRecorderError("unsupported"));
        expect(getUserMedia).not.toHaveBeenCalled();
    });

    it("needs both a camera and a microphone", async () => {
        getUserMedia.mockResolvedValue(new FakeMediaStream([cameraVideo]));

        await expect(new VideoNoteRecorder().start()).rejects.toMatchObject({ reason: "no-device" });
        expect(cameraVideo.stop).toHaveBeenCalled();
    });
});
