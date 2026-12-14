/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    EventStatus,
    EventType,
    MatrixEvent,
    type MatrixClient,
    type Room,
    TypedEventEmitter,
} from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { uploadFile, UploadCanceledError } from "../../ContentMessages";
import { isVideoNote } from "./isVideoNote";
import { type UploadedFile, type VideoNoteContent, withUploadedFiles } from "./createVideoNoteContent";
import { type VideoNoteRecording } from "./VideoNoteRecorder";

/** What a {@link VideoNoteUpload} reports. */
export enum VideoNoteUploadEvent {
    /** Fired when the progress or the state changes. */
    Update = "update",
}

type VideoNoteUploadEventHandlerMap = {
    [VideoNoteUploadEvent.Update]: () => void;
};

/**
 * Where a video note's upload is: its files upload, then the message is sent, unless the upload fails or the user
 * cancels it.
 */
export type VideoNoteUploadState = "uploading" | "sending" | "sent" | "failed" | "cancelled";

const uploads = new WeakMap<MatrixEvent, VideoNoteUpload>();

/**
 * The upload of the video note this local echo shows, while the note is being sent from this device.
 */
export function getVideoNoteUpload(event: MatrixEvent): VideoNoteUpload | undefined {
    return uploads.get(event);
}

/**
 * Adds a video note to the room as a local echo, before its files are uploaded, as Element's client does for any
 * message it sends. It stays queued until the upload ends.
 */
export function addVideoNoteEcho(
    client: MatrixClient,
    room: Room,
    content: VideoNoteContent,
    threadId?: string,
): MatrixEvent {
    const txnId = client.makeTxnId();
    const userId = client.getSafeUserId();
    const event = new MatrixEvent({
        type: EventType.RoomMessage,
        content,
        event_id: `~${room.roomId}:${txnId}`,
        sender: userId,
        room_id: room.roomId,
        origin_server_ts: Date.now(),
    });
    const thread = threadId ? room.getThread(threadId) : undefined;
    if (thread) event.setThread(thread);
    event.setTxnId(txnId);
    event.setStatus(EventStatus.SENDING);
    room.addPendingEvent(event, txnId);
    room.updatePendingEvent(event, EventStatus.QUEUED);
    return event;
}

/**
 * Uploads a video note shown as a local echo, then sends the echo with the uploaded files. The echo plays the
 * recording from memory meanwhile, and shows the progress and a way to cancel.
 */
export class VideoNoteUpload extends TypedEventEmitter<VideoNoteUploadEvent, VideoNoteUploadEventHandlerMap> {
    /** The recording, for the echo to play. */
    public readonly videoUrl: string;
    /** The recording's first frame, for the echo to show. */
    public readonly thumbnailUrl: string;

    private uploadedBytes = { video: 0, thumbnail: 0 };
    private abortController: AbortController | null = null;
    private currentState: VideoNoteUploadState = "uploading";
    private users = 0;
    private urlsRevoked = false;

    public constructor(
        private readonly client: MatrixClient,
        private readonly room: Room,
        public readonly event: MatrixEvent,
        private readonly recording: VideoNoteRecording,
    ) {
        super();
        this.videoUrl = URL.createObjectURL(recording.video);
        this.thumbnailUrl = URL.createObjectURL(recording.thumbnail);
        uploads.set(event, this);
    }

    /** Where the upload is. */
    public get state(): VideoNoteUploadState {
        return this.currentState;
    }

    /**
     * How much of the files has been uploaded, from 0 to 1.
     */
    public get progress(): number {
        const total = this.recording.video.size + this.recording.thumbnail.size;
        if (this.currentState !== "uploading") return 1;
        return total ? Math.min((this.uploadedBytes.video + this.uploadedBytes.thumbnail) / total, 1) : 0;
    }

    /**
     * Uploads the files and sends the message. A failed upload leaves the echo unsent, and Resend starts it again.
     */
    public async upload(): Promise<void> {
        const abortController = new AbortController();
        this.abortController = abortController;
        this.uploadedBytes = { video: 0, thumbnail: 0 };
        if (this.event.status === EventStatus.NOT_SENT) this.room.updatePendingEvent(this.event, EventStatus.QUEUED);
        this.setState("uploading");

        let video: UploadedFile;
        let thumbnail: UploadedFile;
        try {
            [video, thumbnail] = await Promise.all([
                uploadFile(
                    this.client,
                    this.room.roomId,
                    this.recording.video,
                    ({ loaded }) => this.onProgress("video", loaded),
                    abortController,
                ),
                uploadFile(
                    this.client,
                    this.room.roomId,
                    this.recording.thumbnail,
                    ({ loaded }) => this.onProgress("thumbnail", loaded),
                    abortController,
                ),
            ]);
        } catch (error) {
            if (abortController.signal.aborted || error instanceof UploadCanceledError) return;
            logger.error("Unable to upload a video note", error);
            // Resend uploads both files again, so stop the one still uploading.
            abortController.abort();
            this.room.updatePendingEvent(this.event, EventStatus.NOT_SENT);
            this.setState("failed");
            return;
        }
        if (abortController.signal.aborted) return;

        // The echo becomes the message: the client sends a pending event's content as it is now.
        this.event.event.content = withUploadedFiles(this.event.getContent<VideoNoteContent>(), video, thumbnail);
        this.setState("sending");
        try {
            await this.client.resendEvent(this.event, this.room);
            this.setState("sent");
        } catch (error) {
            // The client marks the message unsent, and Resend sends it again with the files already uploaded.
            logger.error("Unable to send a video note", error);
            this.setState("failed");
        }
        this.revokeUrlsIfUnused();
    }

    /**
     * Stops the upload and removes the echo.
     */
    public cancel(): void {
        if (this.currentState === "sent" || this.currentState === "cancelled") return;
        this.abortController?.abort();
        if ([EventStatus.QUEUED, EventStatus.NOT_SENT, EventStatus.ENCRYPTING].includes(this.event.status!)) {
            this.client.cancelPendingEvent(this.event);
        }
        this.setState("cancelled");
        this.revokeUrlsIfUnused();
    }

    /**
     * Keeps the recording's URLs alive while the returned function hasn't been called, as the echo plays from them.
     */
    public use(): () => void {
        this.users++;
        let released = false;
        return () => {
            if (released) return;
            released = true;
            this.users--;
            this.revokeUrlsIfUnused();
        };
    }

    /**
     * Whether the files still have to be uploaded before the message can be sent.
     */
    public get needsUpload(): boolean {
        const content = this.event.getContent();
        return !content.url && !content.file;
    }

    private onProgress(file: "video" | "thumbnail", loaded: number): void {
        this.uploadedBytes[file] = loaded;
        this.emit(VideoNoteUploadEvent.Update);
    }

    private setState(state: VideoNoteUploadState): void {
        this.currentState = state;
        this.emit(VideoNoteUploadEvent.Update);
    }

    private revokeUrlsIfUnused(): void {
        const finished =
            this.currentState === "sent" ||
            this.currentState === "cancelled" ||
            this.event.status === EventStatus.SENT ||
            this.event.status === null;
        if (!finished || this.users > 0 || this.urlsRevoked) return;
        this.urlsRevoked = true;
        URL.revokeObjectURL(this.videoUrl);
        URL.revokeObjectURL(this.thumbnailUrl);
    }
}

/**
 * Resends a video note whose upload failed by uploading it again. A note left unsent from an earlier session has
 * lost its recording, so it can't be sent and goes. Returns null for any other message, which Element resends.
 */
export function resendVideoNote(client: MatrixClient, event: MatrixEvent): Promise<void> | null {
    const upload = getVideoNoteUpload(event);
    if (upload?.needsUpload) return upload.upload();
    const content = event.getContent();
    if (!upload && isVideoNote(content) && !content.url && !content.file) {
        client.cancelPendingEvent(event);
        return Promise.resolve();
    }
    return null;
}
