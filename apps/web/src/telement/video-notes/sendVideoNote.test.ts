/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    EventStatus,
    type MatrixClient,
    MatrixEvent,
    PendingEventOrdering,
    Room,
    THREAD_RELATION_TYPE,
} from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import { flushPromises, mkEvent, stubClient } from "test-utils";

import { uploadFile, UploadFailedError } from "../../ContentMessages";
import { doMaybeLocalRoomAction } from "../../utils/local-room";
import { LOCAL_ROOM_ID_PREFIX, LocalRoom } from "../../models/LocalRoom";
import Resend from "../../Resend";
import { sendVideoNote } from "./sendVideoNote";
import { getVideoNoteUpload, resendVideoNote, VideoNoteUploadEvent } from "./VideoNoteUpload";
import { type VideoNoteRecording } from "./VideoNoteRecorder";

vi.mock("../../ContentMessages", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../ContentMessages")>()),
    uploadFile: vi.fn(),
}));

vi.mock("../../utils/local-room", () => ({
    doMaybeLocalRoomAction: vi.fn(),
}));

const ROOM_ID = "!room:example.org";

const recording: VideoNoteRecording = {
    video: new Blob(["v".repeat(1000)], { type: "video/mp4" }),
    thumbnail: new Blob(["t".repeat(100)], { type: "image/jpeg" }),
    blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
    durationMs: 3200,
};

type Upload = Awaited<ReturnType<typeof uploadFile>>;

/** An upload the test finishes by hand, reporting progress through the handler it was given. */
interface PendingUpload {
    file: Blob;
    progress: (loaded: number) => void;
    resolve: (result: Upload) => void;
    reject: (error: unknown) => void;
    signal: AbortSignal;
}

describe("sendVideoNote", () => {
    let client: MatrixClient;
    let room: Room;
    let pending: PendingUpload[];

    function finishUploads(video: Upload, thumbnail: Upload): void {
        pending.find((upload) => upload.file === recording.video)!.resolve(video);
        pending.find((upload) => upload.file === recording.thumbnail)!.resolve(thumbnail);
    }

    beforeEach(() => {
        client = stubClient();
        room = new Room(ROOM_ID, client, client.getSafeUserId(), {
            pendingEventOrdering: PendingEventOrdering.Detached,
        });
        vi.mocked(client.cancelPendingEvent).mockImplementation((event) =>
            room.updatePendingEvent(event, EventStatus.CANCELLED),
        );
        vi.mocked(client.resendEvent).mockImplementation(async (event) => {
            room.updatePendingEvent(event, EventStatus.SENDING);
            room.updatePendingEvent(event, EventStatus.SENT, "$sent");
            return { event_id: "$sent" };
        });
        pending = [];
        vi.mocked(uploadFile).mockImplementation(
            (_client, _roomId, file, progressHandler, controller) =>
                new Promise((resolve, reject) => {
                    pending.push({
                        file,
                        progress: (loaded) => progressHandler?.({ loaded, total: file.size }),
                        resolve,
                        reject,
                        signal: controller?.signal ?? new AbortController().signal,
                    });
                }),
        );
        vi.spyOn(URL, "createObjectURL").mockImplementation((blob) =>
            blob === recording.video ? "blob:video" : "blob:thumbnail",
        );
        vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("shows the note at once as a queued echo playing the recording", () => {
        const upload = sendVideoNote({ client, room, recording })!;

        const [echo] = room.getPendingEvents();
        expect(echo).toBe(upload.event);
        expect(echo.status).toBe(EventStatus.QUEUED);
        expect(echo.getSender()).toBe(client.getSafeUserId());
        expect(echo.getContent()).toMatchObject({
            "msgtype": "m.video",
            "body": "Video message.mp4",
            "info": { duration: 3200, w: 512, h: 512, size: 1000, mimetype: "video/mp4" },
            "org.interferolog.circle": true,
        });
        expect(echo.getContent()).not.toHaveProperty("url");
        expect(getVideoNoteUpload(echo)).toBe(upload);
        expect(upload.state).toBe("uploading");
        expect(upload.videoUrl).toBe("blob:video");
        expect(upload.thumbnailUrl).toBe("blob:thumbnail");
        expect(client.sendMessage).not.toHaveBeenCalled();
    });

    it("reports the progress of both files", () => {
        const upload = sendVideoNote({ client, room, recording })!;
        const onUpdate = vi.fn();
        upload.on(VideoNoteUploadEvent.Update, onUpdate);

        pending[0].progress(pending[0].file.size / 2);
        pending[1].progress(pending[1].file.size / 2);

        expect(upload.progress).toBeCloseTo(0.5);
        expect(onUpdate).toHaveBeenCalledTimes(2);
    });

    it("sends the echo with the uploaded files", async () => {
        const upload = sendVideoNote({ client, room, recording })!;

        finishUploads({ url: "mxc://example.org/video" }, { url: "mxc://example.org/thumb" });
        await flushPromises();

        expect(client.resendEvent).toHaveBeenCalledWith(upload.event, room);
        expect(upload.event.getContent()).toMatchObject({
            url: "mxc://example.org/video",
            info: { thumbnail_url: "mxc://example.org/thumb", duration: 3200 },
        });
        expect(upload.state).toBe("sent");
        expect(upload.event.getId()).toBe("$sent");
    });

    it("replies and mentions the author of the message it replies to", () => {
        const replyToEvent = mkEvent({
            event: true,
            type: "m.room.message",
            room: ROOM_ID,
            user: "@leo:example.org",
            content: { msgtype: "m.text", body: "Look at the boat" },
            id: "$boat",
        });

        const upload = sendVideoNote({ client, room, recording, replyToEvent })!;

        expect(upload.event.getContent()).toMatchObject({
            "m.relates_to": { "m.in_reply_to": { event_id: "$boat" } },
            "m.mentions": { user_ids: ["@leo:example.org"] },
        });
    });

    it("sends in a thread", () => {
        const relation = { rel_type: THREAD_RELATION_TYPE.name, event_id: "$root" };

        const upload = sendVideoNote({ client, room, recording, relation })!;

        expect(upload.event.getContent()["m.relates_to"]).toMatchObject(relation);
    });

    it("cancels the upload and removes the echo", async () => {
        const upload = sendVideoNote({ client, room, recording })!;

        upload.cancel();
        await flushPromises();

        expect(pending.every((upload) => upload.signal.aborted)).toBe(true);
        expect(room.getPendingEvents()).toHaveLength(0);
        expect(upload.state).toBe("cancelled");
        expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:video");
        expect(client.resendEvent).not.toHaveBeenCalled();
    });

    it("keeps the recording's URLs while the echo plays them", async () => {
        const upload = sendVideoNote({ client, room, recording })!;
        const release = upload.use();

        finishUploads({ url: "mxc://example.org/video" }, { url: "mxc://example.org/thumb" });
        await flushPromises();
        expect(URL.revokeObjectURL).not.toHaveBeenCalled();

        release();
        expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:video");
        expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:thumbnail");
    });

    it("leaves the echo unsent when the upload fails, and Resend uploads it again", async () => {
        const upload = sendVideoNote({ client, room, recording })!;

        pending[0].reject(new UploadFailedError(new Error("offline")));
        await flushPromises();
        expect(upload.state).toBe("failed");
        expect(upload.event.status).toBe(EventStatus.NOT_SENT);
        expect(pending[1].signal.aborted).toBe(true);

        pending = [];
        void Resend.resend(client, upload.event);
        expect(upload.state).toBe("uploading");
        expect(upload.event.status).toBe(EventStatus.QUEUED);
        finishUploads({ url: "mxc://example.org/video" }, { url: "mxc://example.org/thumb" });
        await flushPromises();

        expect(upload.state).toBe("sent");
        expect(upload.event.getContent().url).toBe("mxc://example.org/video");
    });

    it("leaves the uploaded files in place when only sending fails", async () => {
        vi.mocked(client.resendEvent).mockRejectedValueOnce(new Error("offline"));
        const upload = sendVideoNote({ client, room, recording })!;

        finishUploads({ url: "mxc://example.org/video" }, { url: "mxc://example.org/thumb" });
        await flushPromises();

        expect(upload.state).toBe("failed");
        expect(upload.needsUpload).toBe(false);
        expect(resendVideoNote(client, upload.event)).toBeNull();
    });

    it("drops an unsent note left from an earlier session, whose recording is gone", () => {
        const leftover = new MatrixEvent({
            type: "m.room.message",
            room_id: ROOM_ID,
            content: { "msgtype": "m.video", "body": "Video message.mp4", "org.interferolog.circle": true },
        });
        vi.mocked(client.cancelPendingEvent).mockImplementation(() => {});

        expect(resendVideoNote(client, leftover)).not.toBeNull();
        expect(client.cancelPendingEvent).toHaveBeenCalledWith(leftover);
    });

    it("leaves other messages to Element's resend", () => {
        const text = new MatrixEvent({ type: "m.room.message", content: { msgtype: "m.text", body: "hi" } });

        expect(resendVideoNote(client, text)).toBeNull();
    });

    it("uploads into a direct message once it exists, without an echo", async () => {
        const localRoom = new LocalRoom(`${LOCAL_ROOM_ID_PREFIX}dm`, client, client.getSafeUserId());

        expect(sendVideoNote({ client, room: localRoom, recording })).toBeNull();

        expect(doMaybeLocalRoomAction).toHaveBeenCalledWith(localRoom.roomId, expect.any(Function), client);
        const send = vi.mocked(doMaybeLocalRoomAction).mock.calls[0][1];
        const sent = send("!dm:example.org");
        finishUploads({ url: "mxc://example.org/video" }, { url: "mxc://example.org/thumb" });
        await sent;
        expect(client.sendMessage).toHaveBeenCalledWith(
            "!dm:example.org",
            expect.objectContaining({ url: "mxc://example.org/video", body: "Video message.mp4" }),
        );
    });

    it("logs a failed upload into a new direct message", async () => {
        const logError = vi.spyOn(logger, "error").mockImplementation(() => {});
        const localRoom = new LocalRoom(`${LOCAL_ROOM_ID_PREFIX}dm`, client, client.getSafeUserId());

        sendVideoNote({ client, room: localRoom, recording });

        const send = vi.mocked(doMaybeLocalRoomAction).mock.lastCall![1];
        const sent = send("!dm:example.org");
        pending[0].reject(new UploadFailedError(new Error("offline")));
        await sent;
        expect(logError).toHaveBeenCalledWith(
            "Unable to send a video note to a new direct message",
            expect.any(UploadFailedError),
        );
        expect(client.sendMessage).not.toHaveBeenCalled();
    });
});
