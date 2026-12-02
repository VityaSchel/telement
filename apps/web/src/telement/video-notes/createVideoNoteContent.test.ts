/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";
import { type EncryptedFile } from "matrix-js-sdk/src/types";

import { createVideoNoteContent, withUploadedFiles } from "./createVideoNoteContent";
import { isVideoNote } from "./isVideoNote";
import { type VideoNoteRecording } from "./VideoNoteRecorder";

const recording: VideoNoteRecording = {
    video: new Blob(["v".repeat(4096)], { type: "video/mp4" }),
    mimetype: "video/mp4",
    thumbnail: new Blob(["t".repeat(512)], { type: "image/jpeg" }),
    blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
    durationMs: 8420,
    size: 512,
};

const encryptedFile = (url: string): EncryptedFile => ({
    url,
    key: { alg: "A256CTR", ext: true, k: "key", key_ops: ["encrypt", "decrypt"], kty: "oct" },
    iv: "iv",
    hashes: { sha256: "hash" },
    v: "v2",
});

describe("createVideoNoteContent", () => {
    it("builds an MSC4546 m.video named Video message.mp4, without files", () => {
        expect(createVideoNoteContent(recording)).toEqual({
            "msgtype": "m.video",
            "body": "Video message.mp4",
            "info": {
                "mimetype": "video/mp4",
                "size": 4096,
                "w": 512,
                "h": 512,
                "duration": 8420,
                "thumbnail_info": { mimetype: "image/jpeg", size: 512, w: 512, h: 512 },
                "xyz.amorgan.blurhash": "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
            },
            "org.interferolog.circle": true,
        });
        expect(isVideoNote(createVideoNoteContent(recording))).toBe(true);
    });

    it("leaves the blurhash out when there is none", () => {
        const info = createVideoNoteContent({ ...recording, blurhash: undefined }).info!;
        expect(info).not.toHaveProperty("xyz.amorgan.blurhash");
    });
});

describe("withUploadedFiles", () => {
    it("adds the URLs of files uploaded to an unencrypted room", () => {
        const content = withUploadedFiles(
            createVideoNoteContent(recording),
            { url: "mxc://example.org/video" },
            { url: "mxc://example.org/thumbnail" },
        );

        expect(content.url).toBe("mxc://example.org/video");
        expect(content.info).toMatchObject({ thumbnail_url: "mxc://example.org/thumbnail", duration: 8420 });
        expect(content).not.toHaveProperty("file");
        expect(content.info).not.toHaveProperty("thumbnail_file");
    });

    it("adds the encrypted files of an encrypted room", () => {
        const content = withUploadedFiles(
            createVideoNoteContent(recording),
            { file: encryptedFile("mxc://example.org/video") },
            { file: encryptedFile("mxc://example.org/thumbnail") },
        );

        expect(content.file).toEqual(encryptedFile("mxc://example.org/video"));
        expect(content.info).toMatchObject({ thumbnail_file: encryptedFile("mxc://example.org/thumbnail") });
        expect(content).not.toHaveProperty("url");
        expect(content.info).not.toHaveProperty("thumbnail_url");
        expect(content["org.interferolog.circle"]).toBe(true);
    });
});
