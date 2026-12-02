/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "test-utils-rtl";
import { type MatrixClient, type MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";
import { getRoomContext, mkEvent, stubClient, withClientContextRenderOptions } from "test-utils";

import ReplyChain from "../../components/views/elements/ReplyChain";
import ReplyPreview from "../../components/views/rooms/ReplyPreview";
import { ScopedRoomContextProvider } from "../../contexts/ScopedRoomContext";
import SettingsStore from "../../settings/SettingsStore";
import { MediaPreviewValue } from "../../@types/media_preview";
import { decryptFile } from "../../utils/DecryptFile";

vi.mock("../../utils/DecryptFile", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../utils/DecryptFile")>()),
    decryptFile: vi.fn(),
}));

const ALICE = "@alice:example.org";

describe("Reply quotes of round video notes", () => {
    let cli: MatrixClient;
    let room: Room;

    beforeEach(async () => {
        cli = stubClient();
        const { room_id: roomId } = await cli.createRoom({});
        room = cli.getRoom(roomId)!;
        vi.mocked(decryptFile).mockResolvedValue(new Blob(["still"], { type: "image/jpeg" }));
        vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:still");
    });

    afterEach(() => {
        SettingsStore.reset();
        vi.restoreAllMocks();
    });

    function mkNote(content: Record<string, unknown> = {}): MatrixEvent {
        return mkEvent({
            event: true,
            type: "m.room.message",
            user: ALICE,
            room: room.roomId,
            id: "$note",
            content: {
                "msgtype": "m.video",
                "body": "Video message.mp4",
                "url": "mxc://server/note",
                "org.interferolog.circle": true,
                "info": { w: 512, h: 512, duration: 7000, mimetype: "video/mp4", thumbnail_url: "mxc://server/still" },
                ...content,
            },
        });
    }

    function mkEncryptedNote(): MatrixEvent {
        return mkNote({
            url: undefined,
            file: { url: "mxc://server/note" },
            info: {
                w: 512,
                h: 512,
                duration: 7000,
                mimetype: "video/mp4",
                thumbnail_file: { url: "mxc://server/still" },
                thumbnail_info: { mimetype: "image/jpeg" },
            },
        });
    }

    /** A message's reply quote in the timeline, quoting the note. */
    function renderTimelineQuote(note: MatrixEvent): void {
        vi.spyOn(room, "findEventById").mockImplementation((id) => (id === note.getId() ? note : undefined));
        const reply = mkEvent({
            event: true,
            type: "m.room.message",
            user: cli.getSafeUserId(),
            room: room.roomId,
            id: "$reply",
            content: {
                "body": "Is that the little boat from the harbour?",
                "msgtype": "m.text",
                "m.relates_to": { "m.in_reply_to": { event_id: note.getId() } },
            },
        });
        render(
            <ReplyChain parentEv={reply} setQuoteExpanded={vi.fn()} compactPreview={true} />,
            withClientContextRenderOptions(cli),
        );
    }

    /** The composer's reply preview, replying to the note. */
    function renderComposerPreview(note: MatrixEvent): void {
        render(
            <ScopedRoomContextProvider {...getRoomContext(room, {})}>
                <ReplyPreview replyToEvent={note} />
            </ScopedRoomContextProvider>,
            withClientContextRenderOptions(cli),
        );
    }

    function still(): HTMLImageElement | null {
        return screen.getByTestId("video-note-quote-thumbnail").querySelector("img");
    }

    describe.each([
        ["a message's reply quote", renderTimelineQuote],
        ["the composer's reply preview", renderComposerPreview],
    ])("in %s", (_surface, renderQuote) => {
        it.each(["org.interferolog.circle", "m.circle"])(
            "quotes a note marked with %s as its still in a circle and Video message",
            (key) => {
                renderQuote(mkNote({ "org.interferolog.circle": undefined, [key]: true }));
                const body = screen.getByTestId("reply-tile-body");

                expect(body).toHaveTextContent(/^Video message$/);
                expect(still()).toHaveAttribute("src", "http://this.is.a.url/server/still");
                expect(body.querySelector("video")).toBeNull();
            },
        );

        it("decrypts the still of a note in an encrypted room", async () => {
            renderQuote(mkEncryptedNote());

            await waitFor(() => expect(still()).toHaveAttribute("src", "blob:still"));
            expect(decryptFile).toHaveBeenCalledWith({ url: "mxc://server/still" }, { mimetype: "image/jpeg" });
            expect(screen.getByTestId("reply-tile-body")).toHaveTextContent(/^Video message$/);
        });

        it("draws a plain circle, without decrypting the still, while media is hidden", async () => {
            const getValue = SettingsStore.getValue;
            vi.spyOn(SettingsStore, "getValue").mockImplementation((setting, ...args) =>
                setting === "mediaPreviewConfig"
                    ? { invite_avatars: MediaPreviewValue.Off, media_previews: MediaPreviewValue.Off }
                    : getValue(setting, ...args),
            );

            renderQuote(mkEncryptedNote());

            expect(screen.getByTestId("reply-tile-body")).toHaveTextContent(/^Video message$/);
            expect(screen.getByTestId("video-note-quote-thumbnail")).toBeInTheDocument();
            expect(still()).toBeNull();
            expect(decryptFile).not.toHaveBeenCalled();
        });

        it("quotes a video with the flag false as an ordinary video", () => {
            renderQuote(mkNote({ "org.interferolog.circle": false }));

            expect(screen.queryByTestId("video-note-quote-thumbnail")).toBeNull();
            expect(screen.getByTestId("reply-tile-body")).not.toHaveTextContent(/^Video message$/);
        });
    });

    it("keeps the quote's sender row above the note in a message's reply quote", () => {
        renderTimelineQuote(mkNote());

        const sender = screen.getByTestId("reply-tile-sender");
        expect(sender).toHaveTextContent(ALICE);
        expect(sender.compareDocumentPosition(screen.getByTestId("video-note-quote-thumbnail"))).toBe(
            Node.DOCUMENT_POSITION_FOLLOWING,
        );
    });

    it("titles the composer's reply preview with the note's sender", () => {
        renderComposerPreview(mkNote());

        expect(
            screen.getByText((_, element) => element?.textContent === `Reply to ${ALICE}`, {
                selector: ".mx_ReplyPreview_title",
            }),
        ).toBeInTheDocument();
        expect(screen.queryByTestId("reply-tile-sender")).toBeNull();
    });
});
