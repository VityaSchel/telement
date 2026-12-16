/*
Copyright 2024 New Vector Ltd.
Copyright 2022 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, beforeAll } from "vitest";
import { type MatrixEvent, RelationType } from "matrix-js-sdk/src/matrix";
import { DecryptionFailureCode } from "matrix-js-sdk/src/crypto-api";
import { mkDecryptionFailureMatrixEvent } from "matrix-js-sdk/src/testing";
import { mkEvent, stubClient } from "test-utils";

// Import directly from the file to avoid circular dependencies with MessagePreviewStore
import { MessageEventPreview } from "./MessageEventPreview";
import { MatrixClientPeg } from "../../../MatrixClientPeg";

describe("MessageEventPreview", () => {
    const preview = new MessageEventPreview();
    const userId = "@user:example.com";

    beforeAll(() => {
        stubClient();
    });

    describe("getTextFor", () => {
        it("when called with an event with empty content should return null", () => {
            const event = mkEvent({
                event: true,
                content: {},
                user: userId,
                type: "m.room.message",
            });
            expect(preview.getTextFor(event)).toBeNull();
        });

        it("when called with an event with empty body should return null", () => {
            const event = mkEvent({
                event: true,
                content: {
                    body: "",
                },
                user: userId,
                type: "m.room.message",
            });
            expect(preview.getTextFor(event)).toBeNull();
        });

        it("when called with an event with body should return »user: body«", () => {
            const event = mkEvent({
                event: true,
                content: {
                    body: "test body",
                },
                user: userId,
                type: "m.room.message",
            });
            expect(preview.getTextFor(event)).toBe(`${userId}: test body`);
        });

        it("when called for a replaced event with new content should return the new content body", () => {
            const event = mkEvent({
                event: true,
                content: {
                    ["m.new_content"]: {
                        body: "test new content body",
                    },
                    ["m.relates_to"]: {
                        rel_type: RelationType.Replace,
                        event_id: "$asd123",
                    },
                },
                user: userId,
                type: "m.room.message",
            });
            expect(preview.getTextFor(event)).toBe(`${userId}: test new content body`);
        });

        it("should return »user: Unable to decrypt message« for a decryption failure", async () => {
            const event = await mkDecryptionFailureMatrixEvent({
                code: DecryptionFailureCode.MEGOLM_UNKNOWN_INBOUND_SESSION_ID,
                msg: "The sender's device has not sent us the keys for this message.",
                roomId: "!room:example.com",
                sender: userId,
            });
            expect(preview.getTextFor(event)).toBe(`${userId}: Unable to decrypt message`);
        });

        it("names a verification request instead of showing its fallback text", () => {
            const request = mkEvent({
                event: true,
                type: "m.room.message",
                user: userId,
                room: "!room:example.com",
                content: {
                    msgtype: "m.key.verification.request",
                    body: `${userId} is requesting to verify your key, but your client does not support in-chat key verification.`,
                    from_device: "DEVICE",
                    methods: ["m.sas.v1"],
                    to: "@bob:example.com",
                },
            });

            expect(preview.getTextFor(request)).toBe(`${userId}: Verification request`);
        });

        describe("round video notes", () => {
            const noteKeys = ["org.interferolog.circle", "m.circle"];
            const mkNote = (content: Record<string, unknown>, sender = userId): MatrixEvent =>
                mkEvent({
                    event: true,
                    type: "m.room.message",
                    user: sender,
                    room: "!room:example.com",
                    content: { msgtype: "m.video", body: "Video message.mp4", url: "mxc://server/note", ...content },
                });

            it.each(noteKeys)("names a note marked with %s a video message, after its sender in a group", (key) => {
                expect(preview.getTextFor(mkNote({ [key]: true }))).toBe(`${userId}: Video message`);
            });

            it.each(noteKeys)(
                "names a note marked with %s a video message on its own where messages take no sender",
                (key) => {
                    const own = mkNote({ [key]: true }, MatrixClientPeg.safeGet().getSafeUserId());

                    expect(preview.getTextFor(mkNote({ [key]: true }), undefined, true)).toBe("Video message");
                    expect(preview.getTextFor(own)).toBe("Video message");
                },
            );

            it("names a note that replies to a message a video message", () => {
                const note = mkNote({
                    "org.interferolog.circle": true,
                    "m.relates_to": { "m.in_reply_to": { event_id: "$replied" } },
                });

                expect(preview.getTextFor(note)).toBe(`${userId}: Video message`);
            });

            it.each(noteKeys)("keeps the file name of a video with %s false", (key) => {
                expect(preview.getTextFor(mkNote({ [key]: false }))).toBe(`${userId}: Video message.mp4`);
            });

            it("keeps the file name of a picture marked as a circle, which isn't a note", () => {
                const image = mkNote({ "msgtype": "m.image", "body": "photo.jpg", "org.interferolog.circle": true });

                expect(preview.getTextFor(image)).toBe(`${userId}: photo.jpg`);
            });
        });
    });
});
