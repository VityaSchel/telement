/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "test-utils-rtl";
import { EventType, MatrixEvent } from "matrix-js-sdk/src/matrix";
import { stubClient } from "test-utils";

import { useMediaVisible } from "../../hooks/useMediaVisible";
import { type MediaEventHelper } from "../../utils/MediaEventHelper";
import { VideoNoteQuoteFactory } from "./VideoNoteQuoteFactory";

vi.mock("../../hooks/useMediaVisible", () => ({
    useMediaVisible: vi.fn(),
}));

describe("VideoNoteQuoteFactory", () => {
    const createEvent = (content: Record<string, unknown> = {}): MatrixEvent =>
        new MatrixEvent({
            type: EventType.RoomMessage,
            room_id: "!room:server",
            event_id: "$note:server",
            sender: "@alice:server",
            content: {
                "msgtype": "m.video",
                "body": "Video message.mp4",
                "url": "mxc://server/note",
                "m.circle": true,
                "info": { mimetype: "video/mp4", thumbnail_url: "mxc://server/still" },
                ...content,
            },
        });

    const encryptedEvent = (): MatrixEvent =>
        createEvent({
            url: undefined,
            file: { url: "mxc://server/note" },
            info: { mimetype: "video/mp4", thumbnail_file: { url: "mxc://server/still" } },
        });

    const helperDecryptingTo = (url: string): MediaEventHelper =>
        ({
            media: { isEncrypted: true },
            thumbnailUrl: { value: Promise.resolve(url) },
        }) as unknown as MediaEventHelper;

    const still = (): HTMLImageElement | null => screen.getByTestId("video-note-quote-thumbnail").querySelector("img");

    beforeEach(() => {
        stubClient();
        vi.mocked(useMediaVisible).mockReturnValue([true, vi.fn()]);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("quotes a note as a video message beside its still", () => {
        render(<VideoNoteQuoteFactory mxEvent={createEvent()} />);

        expect(screen.getByText("Video message")).toBeInTheDocument();
        expect(still()).toHaveAttribute("src", "http://this.is.a.url/server/still");
        expect(screen.queryByText("Video message.mp4")).toBeNull();
    });

    it("decrypts the still of a note in an encrypted room", async () => {
        render(
            <VideoNoteQuoteFactory mxEvent={encryptedEvent()} mediaEventHelper={helperDecryptingTo("blob:still")} />,
        );

        expect(still()).toBeNull();
        await waitFor(() => expect(still()).toHaveAttribute("src", "blob:still"));
    });

    it("draws a plain circle while media is hidden, and the still once it is shown", async () => {
        vi.mocked(useMediaVisible).mockReturnValue([false, vi.fn()]);
        const mxEvent = encryptedEvent();
        const helper = helperDecryptingTo("blob:still");
        const { rerender } = render(<VideoNoteQuoteFactory mxEvent={mxEvent} mediaEventHelper={helper} />);

        expect(screen.getByText("Video message")).toBeInTheDocument();
        expect(still()).toBeNull();

        vi.mocked(useMediaVisible).mockReturnValue([true, vi.fn()]);
        rerender(<VideoNoteQuoteFactory mxEvent={mxEvent} mediaEventHelper={helper} />);

        await waitFor(() => expect(still()).toHaveAttribute("src", "blob:still"));
    });

    it("decrypts the still once a helper arrives, as it does when the note itself is decrypted", async () => {
        const mxEvent = encryptedEvent();
        const { rerender } = render(<VideoNoteQuoteFactory mxEvent={mxEvent} />);
        expect(still()).toBeNull();

        rerender(<VideoNoteQuoteFactory mxEvent={mxEvent} mediaEventHelper={helperDecryptingTo("blob:still")} />);

        await waitFor(() => expect(still()).toHaveAttribute("src", "blob:still"));
    });
});
