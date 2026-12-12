/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { validateImageOrVideoMimetype, validateStickerMimetype } from "./validateMediaMimetype";

describe("validateImageOrVideoMimetype", () => {
    it.each([
        { name: "a picture", content: { body: "cat.png", info: { mimetype: "image/png" } } },
        { name: "a video", content: { body: "cat.mp4", info: { mimetype: "video/mp4" } } },
        { name: "a picture without a mimetype", content: { body: "cat.jpg" } },
        { name: "a captioned picture", content: { body: "Look at this", filename: "cat.png" } },
        {
            name: "a picture with a thumbnail",
            content: { body: "cat.png", info: { thumbnail_info: { mimetype: "image/jpeg" } } },
        },
        {
            name: "a round video note named without a file, by its video mimetype",
            content: {
                "msgtype": "m.video",
                "body": "Video message",
                "info": { mimetype: "video/mp4", thumbnail_info: { mimetype: "image/jpeg" } },
                "org.interferolog.circle": true,
            },
        },
        {
            name: "a round video note by MSC4546's stable flag, whatever its file name says",
            content: {
                "msgtype": "m.video",
                "body": "note.html",
                "info": { mimetype: "video/webm" },
                "m.circle": true,
            },
        },
    ])("accepts $name", ({ content }) => {
        expect(validateImageOrVideoMimetype(content)).toBe(true);
    });

    it.each([
        { name: "content without a file name", content: {} },
        { name: "a file name without an extension", content: { body: "cat" } },
        { name: "a file name that is not a picture's", content: { body: "cat.pdf" } },
        { name: "a mimetype that is not a picture's", content: { body: "cat.png", info: { mimetype: "text/html" } } },
        {
            name: "a mimetype that does not match the file name",
            content: { body: "cat.png", info: { mimetype: "video/mp4" } },
        },
        {
            name: "a thumbnail that is not a picture",
            content: { body: "cat.png", info: { thumbnail_info: { mimetype: "text/html" } } },
        },
        {
            name: "a video named without a file and without the round video flag",
            content: { msgtype: "m.video", body: "Video message", info: { mimetype: "video/mp4" } },
        },
        {
            name: "a round video note named without a file whose mimetype is not a video's",
            content: {
                "msgtype": "m.video",
                "body": "Video message",
                "info": { mimetype: "text/html" },
                "org.interferolog.circle": true,
            },
        },
        {
            name: "a round video note named without a file whose thumbnail is not a picture",
            content: {
                "msgtype": "m.video",
                "body": "Video message",
                "info": { mimetype: "video/mp4", thumbnail_info: { mimetype: "text/html" } },
                "org.interferolog.circle": true,
            },
        },
        {
            name: "a picture with the round video flag, which only videos carry",
            content: {
                "msgtype": "m.image",
                "body": "Picture",
                "info": { mimetype: "image/png" },
                "org.interferolog.circle": true,
            },
        },
    ])("rejects $name", ({ content }) => {
        expect(validateImageOrVideoMimetype(content)).toBe(false);
    });
});

describe("validateStickerMimetype", () => {
    it.each([
        { name: "a sticker without a mimetype", content: { body: "cat" } },
        { name: "a picture sticker", content: { body: "cat", info: { mimetype: "image/webp" } } },
        {
            name: "a video sticker with a picture as thumbnail",
            content: { body: "cat", info: { mimetype: "video/webm", thumbnail_info: { mimetype: "image/webp" } } },
        },
    ])("accepts $name", ({ content }) => {
        expect(validateStickerMimetype(content)).toBe(true);
    });

    it.each([
        {
            name: "a sticker that is neither a picture nor a video",
            content: { body: "cat", info: { mimetype: "text/html" } },
        },
        {
            name: "a video sticker whose thumbnail is not a picture",
            content: { body: "cat", info: { mimetype: "video/webm", thumbnail_info: { mimetype: "video/webm" } } },
        },
        {
            name: "a thumbnail that is not a picture",
            content: { body: "cat", info: { thumbnail_info: { mimetype: "text/html" } } },
        },
    ])("rejects $name", ({ content }) => {
        expect(validateStickerMimetype(content)).toBe(false);
    });
});
