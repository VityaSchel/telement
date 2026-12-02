/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type IContent, MsgType } from "matrix-js-sdk/src/matrix";
import { type EncryptedFile, type VideoInfo } from "matrix-js-sdk/src/types";

import { BLURHASH_FIELD } from "../../utils/image-media";
import { VIDEO_NOTE_UNSTABLE_KEY } from "./isVideoNote";
import { type VideoNoteRecording } from "./VideoNoteRecorder";

/**
 * Where an uploaded file lives: `url` in unencrypted rooms, `file` in encrypted ones.
 */
export interface UploadedFile {
    url?: string;
    file?: EncryptedFile;
}

/**
 * Content of a video note: an `m.video` with the MSC4546 flag.
 */
export interface VideoNoteContent extends IContent {
    msgtype: MsgType.Video;
    body: string;
    url?: string;
    file?: EncryptedFile;
    info: VideoInfo & { [BLURHASH_FIELD]?: string };
    [VIDEO_NOTE_UNSTABLE_KEY]: true;
}

/**
 * The body other clients show for a video note. It is a file name because Element, and Telement, only show a video
 * as a video when the name's extension matches the mimetype.
 */
export const VIDEO_NOTE_BODY = "Video message.mp4";

/**
 * Builds the content of a video note, without its files: an MSC4546 `m.video` that other clients show as an ordinary
 * video. It is the content of the note's local echo while the files upload; {@link withUploadedFiles} adds them.
 */
export function createVideoNoteContent(recording: VideoNoteRecording): VideoNoteContent {
    const content = {
        msgtype: MsgType.Video,
        body: VIDEO_NOTE_BODY,
        info: {
            mimetype: recording.mimetype,
            size: recording.video.size,
            w: recording.size,
            h: recording.size,
            duration: recording.durationMs,
            thumbnail_info: {
                mimetype: recording.thumbnail.type,
                size: recording.thumbnail.size,
                w: recording.size,
                h: recording.size,
            },
            ...(recording.blurhash && { [BLURHASH_FIELD]: recording.blurhash }),
        },
        [VIDEO_NOTE_UNSTABLE_KEY]: true,
    } satisfies VideoNoteContent;
    return content;
}

/**
 * The content of a video note with its uploaded video and thumbnail.
 */
export function withUploadedFiles(
    content: VideoNoteContent,
    video: UploadedFile,
    thumbnail: UploadedFile,
): VideoNoteContent {
    return {
        ...content,
        ...(video.url && { url: video.url }),
        ...(video.file && { file: video.file }),
        info: {
            ...content.info,
            ...(thumbnail.url && { thumbnail_url: thumbnail.url }),
            ...(thumbnail.file && { thumbnail_file: thumbnail.file }),
        },
    };
}
