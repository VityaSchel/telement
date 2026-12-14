/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    type IEventRelation,
    type MatrixClient,
    type MatrixEvent,
    type Room,
    THREAD_RELATION_TYPE,
} from "matrix-js-sdk/src/matrix";
import { type RoomMessageEventContent } from "matrix-js-sdk/src/types";
import { logger } from "matrix-js-sdk/src/logger";

import { uploadFile } from "../../ContentMessages";
import { attachMentions, attachRelation } from "../../utils/messages";
import { addReplyToMessageContent } from "../../utils/Reply";
import { doMaybeLocalRoomAction } from "../../utils/local-room";
import { isLocalRoom } from "../../utils/localRoom/isLocalRoom";
import { createVideoNoteContent, withUploadedFiles } from "./createVideoNoteContent";
import { addVideoNoteEcho, VideoNoteUpload } from "./VideoNoteUpload";
import { type VideoNoteRecording } from "./VideoNoteRecorder";

/** What {@link sendVideoNote} sends, and where. */
export interface SendVideoNoteOptions {
    client: MatrixClient;
    /** The room to send to, a direct message not created yet included. */
    room: Room;
    recording: VideoNoteRecording;
    /**
     * Thread or other relation the note belongs to.
     */
    relation?: IEventRelation;
    /**
     * Event the note replies to.
     */
    replyToEvent?: MatrixEvent;
}

/**
 * Sends a recorded video note. It shows in the room at once as a local echo playing the recording while its files
 * upload, encrypted in encrypted rooms, and is sent once they have. A direct message that doesn't exist yet gets the
 * note once it is created, without an echo.
 * @returns the upload, or null for a direct message that doesn't exist yet.
 */
export function sendVideoNote({
    client,
    room,
    recording,
    relation,
    replyToEvent,
}: SendVideoNoteOptions): VideoNoteUpload | null {
    const content = createVideoNoteContent(recording);
    attachMentions(client.getSafeUserId(), content, null, replyToEvent);
    attachRelation(content, relation);
    if (replyToEvent) addReplyToMessageContent(content, replyToEvent);

    if (isLocalRoom(room)) {
        void doMaybeLocalRoomAction(
            room.roomId,
            async (roomId) => {
                try {
                    const [video, thumbnail] = await Promise.all([
                        uploadFile(client, roomId, recording.video),
                        uploadFile(client, roomId, recording.thumbnail),
                    ]);
                    await client.sendMessage(
                        roomId,
                        withUploadedFiles(content, video, thumbnail) as RoomMessageEventContent,
                    );
                } catch (error) {
                    logger.error("Unable to send a video note to a new direct message", error);
                }
            },
            client,
        );
        return null;
    }

    const threadId = relation?.rel_type === THREAD_RELATION_TYPE.name ? relation.event_id : undefined;
    const upload = new VideoNoteUpload(client, room, addVideoNoteEcho(client, room, content, threadId), recording);
    void upload.upload();
    return upload;
}
