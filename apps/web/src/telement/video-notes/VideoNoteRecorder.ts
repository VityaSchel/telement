/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { TypedEventEmitter } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import MediaDeviceHandler from "../../MediaDeviceHandler";
import { BlurhashEncoder } from "../../BlurhashEncoder";
import { flattenMp4 } from "./flattenMp4";

/**
 * Width and height of recorded video notes in pixels, as MSC4546 recommends.
 */
export const VIDEO_NOTE_SIZE = 512;

/**
 * Longest video note, in seconds, as in Telegram.
 */
export const VIDEO_NOTE_MAX_SECONDS = 60;

/**
 * Shortest video note, in seconds: anything shorter is thrown away, as Telegram does.
 */
export const VIDEO_NOTE_MIN_SECONDS = 0.5;

const FRAME_RATE = 30;
const VIDEO_BITS_PER_SECOND = 1_000_000;
const AUDIO_BITS_PER_SECOND = 64_000;
const KEY_FRAME_INTERVAL_MS = 1000;
const THUMBNAIL_QUALITY = 0.8;
const BLURHASH_SIZE = 32;
/** Cameras send dark, badly exposed frames while they start, so recording starts after this many. */
const WARM_UP_FRAMES = 10;
const WARM_UP_TIMEOUT_MS = 1000;
const STOP_TIMEOUT_MS = 5000;

/**
 * Recording formats in order of preference: H.264 with AAC, or with Opus where Chromium has no AAC encoder (Linux).
 * Both are MP4, which every Matrix client plays, Apple's players included; WebM doesn't play on Apple devices.
 */
const MIME_TYPES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1.42E01E,opus"];

export type VideoNoteRecorderErrorReason = "unsupported" | "permission-denied" | "no-device" | "failed";

/**
 * Raised when recording can't start, with a reason the UI can explain.
 */
export class VideoNoteRecorderError extends Error {
    public constructor(
        public readonly reason: VideoNoteRecorderErrorReason,
        options?: ErrorOptions,
    ) {
        super(`Unable to record a video note: ${reason}`, options);
        this.name = "VideoNoteRecorderError";
    }
}

/**
 * A finished video note, ready to upload.
 */
export interface VideoNoteRecording {
    /** A flat MP4 file. */
    video: Blob;
    /** Plain mimetype without codec parameters, as Matrix clients expect. */
    mimetype: string;
    /** The first recorded frame as a JPEG. */
    thumbnail: Blob;
    /** A blurhash of the thumbnail, if one could be made. */
    blurhash?: string;
    /** Length in milliseconds, from the file's samples. */
    durationMs: number;
    /** Width and height in pixels. */
    size: number;
}

export enum VideoNoteRecorderEvent {
    /** Fired once the camera has warmed up and recording has started: the timer starts here. */
    Started = "started",
    /** Fired once when the recording reaches {@link VIDEO_NOTE_MAX_SECONDS} and stops by itself. */
    LimitReached = "limit_reached",
    /** Fired when the recording stops because a device went away or the recorder failed. */
    Failed = "failed",
}

type VideoNoteRecorderEventHandlerMap = {
    [VideoNoteRecorderEvent.Started]: () => void;
    [VideoNoteRecorderEvent.LimitReached]: () => void;
    [VideoNoteRecorderEvent.Failed]: () => void;
};

/** Options Chromium takes beyond the ones TypeScript's DOM types list. */
interface ChromiumMediaRecorderOptions extends MediaRecorderOptions {
    videoKeyFrameIntervalDuration?: number;
}

/** Camera constraints with `resizeMode`, which TypeScript's DOM types don't list. */
interface CameraConstraints extends MediaTrackConstraints {
    resizeMode?: ConstrainDOMString;
}

/**
 * Picks the first recording format the browser supports, or undefined if it can't record a video note.
 */
export function chooseVideoNoteMimeType(): string | undefined {
    if (typeof MediaRecorder === "undefined") return undefined;
    return MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
}

/** Why the browser didn't open the camera or microphone. */
export function errorReason(error: unknown): VideoNoteRecorderErrorReason {
    if (error instanceof DOMException) {
        if (error.name === "NotAllowedError" || error.name === "SecurityError") return "permission-denied";
        if (error.name === "NotFoundError" || error.name === "OverconstrainedError") return "no-device";
    }
    return "failed";
}

function deviceConstraint(deviceId: string): MediaTrackConstraints {
    return deviceId && deviceId !== "default" ? { deviceId: { exact: deviceId } } : {};
}

/** Chromium's "breakout box", which hands a track's frames to the page and makes a track of frames the page makes. */
interface BreakoutBox {
    MediaStreamTrackProcessor: new (init: { track: MediaStreamTrack }) => { readable: ReadableStream<VideoFrame> };
    MediaStreamTrackGenerator: new (init: { kind: "video" }) => MediaStreamTrack & {
        writable: WritableStream<VideoFrame>;
    };
}

function breakoutBox(): BreakoutBox | null {
    const scope = globalThis as unknown as Partial<BreakoutBox>;
    return scope.MediaStreamTrackProcessor && scope.MediaStreamTrackGenerator ? (scope as BreakoutBox) : null;
}

/**
 * Draws the circle in the middle of a picture of this size onto the context, filling it, and black around it. Telement
 * only shows the circle, so what the camera sees around it mustn't get into a file either.
 */
function drawCircle(
    context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    source: CanvasImageSource,
    width: number,
    height: number,
): boolean {
    if (!width || !height) return false;
    const square = Math.min(width, height);
    const radius = VIDEO_NOTE_SIZE / 2;
    context.save();
    context.fillStyle = "#000";
    context.fillRect(0, 0, VIDEO_NOTE_SIZE, VIDEO_NOTE_SIZE);
    context.beginPath();
    context.arc(radius, radius, radius, 0, 2 * Math.PI);
    context.clip();
    context.drawImage(
        source,
        (width - square) / 2,
        (height - square) / 2,
        square,
        square,
        0,
        0,
        VIDEO_NOTE_SIZE,
        VIDEO_NOTE_SIZE,
    );
    context.restore();
    return true;
}

/**
 * Paints what is around the circle of a square picture in the circle's average color, so that a blurhash of it, which
 * mixes neighboring colors, isn't darkened by the black corners.
 */
export function fillAroundCircle({ data, width }: ImageData): void {
    const radius = width / 2;
    const isInside = (pixel: number): boolean =>
        Math.hypot((pixel % width) + 0.5 - radius, Math.floor(pixel / width) + 0.5 - radius) < radius - 1;
    const pixels = Array.from({ length: data.length / 4 }, (_, pixel) => pixel);
    const inside = pixels.filter(isInside);
    const average = [0, 1, 2].map(
        (channel) => inside.reduce((sum, pixel) => sum + data[pixel * 4 + channel], 0) / inside.length,
    );
    for (const pixel of pixels) {
        if (!isInside(pixel)) data.set(average, pixel * 4);
    }
}

/** Calls back on each new frame of the video, or every frame interval where the browser can't tell frames apart. */
function onEachFrame(video: HTMLVideoElement, callback: () => void): () => void {
    let stopped = false;
    if (typeof video.requestVideoFrameCallback === "function") {
        let handle = 0;
        const next = (): void => {
            if (stopped) return;
            callback();
            handle = video.requestVideoFrameCallback(next);
        };
        handle = video.requestVideoFrameCallback(next);
        return () => {
            stopped = true;
            video.cancelVideoFrameCallback(handle);
        };
    }
    const timer = setInterval(callback, 1000 / FRAME_RATE);
    return () => clearInterval(timer);
}

/**
 * The circle in the middle of the camera's picture on a black 512 px square, drawn frame by frame onto a canvas, with
 * the track that carries it.
 */
class SquareCamera {
    public readonly track: MediaStreamTrack;
    public readonly canvas: HTMLCanvasElement | OffscreenCanvas;
    private framesDrawn = 0;
    private frameWaiters: Array<{ count: number; resolve: () => void }> = [];
    private stopDrawing: () => void;

    public constructor(cameraTrack: MediaStreamTrack) {
        const box = breakoutBox();
        if (box && typeof OffscreenCanvas !== "undefined") {
            // Frames come as they arrive, without the page drawing anything, so this goes on in a hidden window.
            // Chromium's own crop and scale only marks the square to show: its encoder would record the camera's size.
            const canvas = new OffscreenCanvas(VIDEO_NOTE_SIZE, VIDEO_NOTE_SIZE);
            const context = canvas.getContext("2d");
            if (!context) throw new VideoNoteRecorderError("unsupported");
            const processor = new box.MediaStreamTrackProcessor({ track: cameraTrack });
            const generator = new box.MediaStreamTrackGenerator({ kind: "video" });
            const abort = new AbortController();
            const square = new TransformStream<VideoFrame, VideoFrame>({
                transform: (frame, controller): void => {
                    const drawn = drawCircle(context, frame, frame.displayWidth, frame.displayHeight);
                    const timestamp = frame.timestamp;
                    frame.close();
                    if (!drawn) return;
                    controller.enqueue(new VideoFrame(canvas, { timestamp }));
                    this.onFrameDrawn();
                },
            });
            processor.readable
                .pipeThrough(square, { signal: abort.signal })
                .pipeTo(generator.writable, { signal: abort.signal })
                .catch(() => {});
            this.canvas = canvas;
            this.track = generator;
            this.stopDrawing = () => abort.abort();
            return;
        }

        const canvas = document.createElement("canvas");
        canvas.width = VIDEO_NOTE_SIZE;
        canvas.height = VIDEO_NOTE_SIZE;
        const context = canvas.getContext("2d");
        if (!context || typeof canvas.captureStream !== "function") throw new VideoNoteRecorderError("unsupported");
        const video = document.createElement("video");
        video.muted = true;
        video.playsInline = true;
        video.srcObject = new MediaStream([cameraTrack]);
        video.play()?.catch(() => {});
        const stopFrames = onEachFrame(video, () => {
            if (drawCircle(context, video, video.videoWidth, video.videoHeight)) this.onFrameDrawn();
        });
        this.canvas = canvas;
        this.track = canvas.captureStream(FRAME_RATE).getVideoTracks()[0];
        this.stopDrawing = () => {
            stopFrames();
            video.srcObject = null;
        };
    }

    /** Resolves once this many frames have been drawn. */
    public waitForFrames(count: number): Promise<void> {
        if (this.framesDrawn >= count) return Promise.resolve();
        return new Promise((resolve) => this.frameWaiters.push({ count, resolve }));
    }

    public stop(): void {
        this.stopDrawing();
        this.track.stop();
    }

    private onFrameDrawn(): void {
        this.framesDrawn++;
        this.frameWaiters = this.frameWaiters.filter(({ count, resolve }) => {
            if (this.framesDrawn < count) return true;
            resolve();
            return false;
        });
    }
}

/**
 * Records a square video note from the camera and microphone chosen in Settings › Voice & video.
 *
 * The circle in the middle of each camera frame is scaled to 512 px (`SquareCamera`), from frames Chromium already
 * crops to a square where it can (`resizeMode: "crop-and-scale"`). The encoder, the preview and the thumbnail only get
 * that circle, on black. The recording starts once the camera has sent its first,
 * often dark, frames, stops by itself after {@link VIDEO_NOTE_MAX_SECONDS}, and Chromium's fragmented MP4 is
 * rewritten as a flat one, which other players can seek and read the length of.
 */
export class VideoNoteRecorder extends TypedEventEmitter<VideoNoteRecorderEvent, VideoNoteRecorderEventHandlerMap> {
    private cameraStream: MediaStream | null = null;
    private squareCamera: SquareCamera | null = null;
    private squareStream: MediaStream | null = null;
    private recorder: MediaRecorder | null = null;
    private audioContext: AudioContext | null = null;
    private analyser: AnalyserNode | null = null;
    private levelSamples: Float32Array<ArrayBuffer> | null = null;
    private limitTimer: ReturnType<typeof setTimeout> | null = null;
    private thumbnail: Promise<Blob | null> = Promise.resolve(null);
    private blurhash: Promise<string | undefined> = Promise.resolve(undefined);
    private chunks: Blob[] = [];
    private startedAt: number | null = null;
    private stoppedAt: number | null = null;
    private finishing: Promise<VideoNoteRecording | null> | null = null;
    private released = false;

    /**
     * The camera's circle while recording, for the preview. It has no sound.
     */
    public get previewStream(): MediaStream | null {
        return this.squareStream;
    }

    /**
     * Whether the camera has warmed up and the recording is running.
     */
    public get isRecording(): boolean {
        return this.startedAt !== null && this.stoppedAt === null;
    }

    /**
     * Seconds recorded so far, 0 until the recording starts.
     */
    public get elapsedSeconds(): number {
        if (this.startedAt === null) return 0;
        const end = this.stoppedAt ?? performance.now();
        return Math.min((end - this.startedAt) / 1000, VIDEO_NOTE_MAX_SECONDS);
    }

    /**
     * How loud the microphone is right now, from 0 to 1.
     */
    public get level(): number {
        if (!this.analyser || !this.levelSamples || this.stoppedAt !== null) return 0;
        this.analyser.getFloatTimeDomainData(this.levelSamples);
        let sum = 0;
        for (const sample of this.levelSamples) sum += sample * sample;
        return Math.min(Math.sqrt(sum / this.levelSamples.length) * 4, 1);
    }

    /**
     * Opens the camera and microphone and starts recording once the camera has warmed up.
     * @throws {VideoNoteRecorderError} if the browser can't record or the devices are unavailable.
     */
    public async start(): Promise<void> {
        const mimeType = chooseVideoNoteMimeType();
        if (!mimeType || !navigator.mediaDevices?.getUserMedia) throw new VideoNoteRecorderError("unsupported");

        try {
            const video: CameraConstraints = {
                ...deviceConstraint(MediaDeviceHandler.getVideoInput()),
                width: { ideal: VIDEO_NOTE_SIZE },
                height: { ideal: VIDEO_NOTE_SIZE },
                aspectRatio: { ideal: 1 },
                frameRate: { ideal: FRAME_RATE },
                resizeMode: { ideal: "crop-and-scale" },
            };
            this.cameraStream = await navigator.mediaDevices.getUserMedia({
                video,
                audio: {
                    ...deviceConstraint(MediaDeviceHandler.getAudioInput()),
                    autoGainControl: { ideal: MediaDeviceHandler.getAudioAutoGainControl() },
                    echoCancellation: { ideal: MediaDeviceHandler.getAudioEchoCancellation() },
                    noiseSuppression: { ideal: MediaDeviceHandler.getAudioNoiseSuppression() },
                },
            });
        } catch (error) {
            throw new VideoNoteRecorderError(errorReason(error), { cause: error });
        }

        if (this.released) {
            this.release();
            return;
        }

        try {
            const videoTrack = this.cameraStream.getVideoTracks()[0];
            const audioTrack = this.cameraStream.getAudioTracks()[0];
            if (!videoTrack || !audioTrack) throw new VideoNoteRecorderError("no-device");

            this.squareCamera = new SquareCamera(videoTrack);
            this.squareStream = new MediaStream([this.squareCamera.track]);
            this.listenToLevel(audioTrack);
            await this.warmUp(this.squareCamera);
            if (this.released) return;
            this.captureThumbnail(this.squareCamera);
            this.startRecording(mimeType, audioTrack);
        } catch (error) {
            this.release();
            throw error instanceof VideoNoteRecorderError
                ? error
                : new VideoNoteRecorderError("failed", { cause: error });
        }
    }

    /**
     * Stops recording and returns the video note, or null if it was shorter than {@link VIDEO_NOTE_MIN_SECONDS}.
     * The camera and microphone are released. Calling it again returns the same note.
     */
    public stop(): Promise<VideoNoteRecording | null> {
        this.finishing ??= this.finish();
        return this.finishing;
    }

    /**
     * Stops recording, discards it and releases the camera and microphone.
     */
    public cancel(): void {
        this.stoppedAt ??= performance.now();
        if (this.recorder && this.recorder.state !== "inactive") this.recorder.stop();
        this.release();
        this.finishing ??= Promise.resolve(null);
    }

    private async finish(): Promise<VideoNoteRecording | null> {
        const recorder = this.recorder;
        if (!recorder) {
            this.release();
            return null;
        }

        this.stoppedAt ??= performance.now();
        if (recorder.state !== "inactive") {
            let timeout: ReturnType<typeof setTimeout> | undefined;
            const stopping = Promise.race([
                new Promise<boolean>((resolve) =>
                    recorder.addEventListener("stop", () => resolve(true), { once: true }),
                ),
                // Chromium's AAC encoder has been seen to stall and never stop
                new Promise<boolean>((resolve) => (timeout = setTimeout(() => resolve(false), STOP_TIMEOUT_MS))),
            ]);
            recorder.stop();
            const stopped = await stopping;
            clearTimeout(timeout);
            if (!stopped) {
                this.release();
                throw new VideoNoteRecorderError("failed");
            }
        }
        this.release();

        if (this.elapsedSeconds < VIDEO_NOTE_MIN_SECONDS) return null;

        const recorded = new Uint8Array(await new Blob(this.chunks).arrayBuffer());
        const flat = flattenMp4(recorded);
        const thumbnail = await this.thumbnail;
        if (!thumbnail || flat.data.byteLength === 0) throw new VideoNoteRecorderError("failed");
        return {
            video: new Blob([flat.data as Uint8Array<ArrayBuffer>], { type: "video/mp4" }),
            mimetype: "video/mp4",
            thumbnail,
            blurhash: await this.blurhash,
            durationMs: flat.durationMs,
            size: VIDEO_NOTE_SIZE,
        };
    }

    private listenToLevel(audioTrack: MediaStreamTrack): void {
        try {
            this.audioContext = new AudioContext();
            this.analyser = this.audioContext.createAnalyser();
            this.analyser.fftSize = 512;
            this.levelSamples = new Float32Array(this.analyser.fftSize);
            this.audioContext.createMediaStreamSource(new MediaStream([audioTrack])).connect(this.analyser);
        } catch (error) {
            // The level only animates the record button, so recording goes on without it.
            logger.warn("Unable to measure the microphone level for a video note", error);
        }
    }

    private async warmUp(camera: SquareCamera): Promise<void> {
        let timeout: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([
            camera.waitForFrames(WARM_UP_FRAMES),
            new Promise<void>((resolve) => (timeout = setTimeout(resolve, WARM_UP_TIMEOUT_MS))),
        ]);
        clearTimeout(timeout);
    }

    private captureThumbnail(camera: SquareCamera): void {
        const canvas = document.createElement("canvas");
        canvas.width = VIDEO_NOTE_SIZE;
        canvas.height = VIDEO_NOTE_SIZE;
        const context = canvas.getContext("2d");
        if (!context) return;
        context.drawImage(camera.canvas, 0, 0);

        this.thumbnail = new Promise((resolve) =>
            canvas.toBlob((blob) => resolve(blob), "image/jpeg", THUMBNAIL_QUALITY),
        );

        const small = document.createElement("canvas");
        small.width = BLURHASH_SIZE;
        small.height = BLURHASH_SIZE;
        const smallContext = small.getContext("2d");
        if (!smallContext) return;
        smallContext.drawImage(canvas, 0, 0, BLURHASH_SIZE, BLURHASH_SIZE);
        const pixels = smallContext.getImageData(0, 0, BLURHASH_SIZE, BLURHASH_SIZE);
        fillAroundCircle(pixels);
        this.blurhash = BlurhashEncoder.instance.getBlurhash(pixels).catch((error) => {
            logger.warn("Unable to make a blurhash for a video note", error);
            return undefined;
        });
    }

    private startRecording(mimeType: string, audioTrack: MediaStreamTrack): void {
        const options: ChromiumMediaRecorderOptions = {
            mimeType,
            videoBitsPerSecond: VIDEO_BITS_PER_SECOND,
            audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
            // Chromium makes a keyframe only every few seconds otherwise, and players seek to keyframes.
            videoKeyFrameIntervalDuration: KEY_FRAME_INTERVAL_MS,
        };
        const recorder = new MediaRecorder(
            new MediaStream([...this.squareStream!.getVideoTracks(), audioTrack]),
            options,
        );
        recorder.addEventListener("dataavailable", (event) => {
            if (event.data.size > 0) this.chunks.push(event.data);
        });
        recorder.addEventListener("error", (event) => {
            logger.error("Video note recorder error", event);
            this.fail();
        });
        for (const track of this.cameraStream!.getTracks()) track.addEventListener("ended", this.fail);
        this.recorder = recorder;

        recorder.start();
        this.startedAt = performance.now();
        this.limitTimer = setTimeout(() => {
            this.limitTimer = null;
            void this.stop();
            this.emit(VideoNoteRecorderEvent.LimitReached);
        }, VIDEO_NOTE_MAX_SECONDS * 1000);
        this.emit(VideoNoteRecorderEvent.Started);
    }

    private fail = (): void => {
        if (this.stoppedAt !== null) return;
        this.cancel();
        this.emit(VideoNoteRecorderEvent.Failed);
    };

    private release(): void {
        this.released = true;
        if (this.limitTimer !== null) clearTimeout(this.limitTimer);
        this.limitTimer = null;
        this.squareCamera?.stop();
        this.squareCamera = null;
        for (const track of this.cameraStream?.getTracks() ?? []) {
            track.removeEventListener("ended", this.fail);
            track.stop();
        }
        void this.audioContext?.close().catch(() => {});
        this.audioContext = null;
        this.analyser = null;
        this.cameraStream = null;
    }
}
