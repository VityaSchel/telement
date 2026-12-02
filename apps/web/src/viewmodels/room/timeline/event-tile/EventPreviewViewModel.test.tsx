/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

// @vitest-environment happy-dom

import React from "react";
import { render, screen, waitFor } from "test-utils-rtl";
import { EventType, type MatrixClient, MatrixEvent, MsgType, Room } from "matrix-js-sdk/src/matrix";
import { vi, describe, it, expect, beforeEach, afterEach, type Mock } from "vitest";
import { mkEvent, stubClient, tearDownAfterTest } from "test-utils";

import { EventPreviewViewModel } from "./EventPreviewViewModel";

describe("EventPreviewViewModel", () => {
    const roomId = "!room:example.com";
    const userId = "@alice:example.com";

    let cli: MatrixClient;
    let decryptEventIfNeeded: Mock<MatrixClient["decryptEventIfNeeded"]>;

    const makeMessageEvent = ({
        body = "Hello",
        msgtype = MsgType.Text,
    }: {
        body?: string;
        msgtype?: MsgType;
    } = {}): MatrixEvent =>
        mkEvent({
            event: true,
            type: EventType.RoomMessage,
            room: roomId,
            user: userId,
            content: {
                body,
                msgtype,
            },
        });

    beforeEach(() => {
        cli = stubClient();
        decryptEventIfNeeded = vi.spyOn(cli, "decryptEventIfNeeded").mockResolvedValue(undefined);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("generates a text preview and tooltip", async () => {
        const mxEvent = makeMessageEvent({ body: "Text preview" });
        const vm = tearDownAfterTest(new EventPreviewViewModel({ cli, mxEvent }));

        await waitFor(() => expect(vm.getSnapshot().previewContent).toBe("Text preview"));

        expect(decryptEventIfNeeded).toHaveBeenCalledWith(mxEvent);
        expect(vm.getSnapshot()).toMatchObject({
            isVisible: true,
            previewContent: "Text preview",
            previewTooltip: "Text preview",
        });
    });

    it("generates prefixed media preview content", async () => {
        const mxEvent = makeMessageEvent({ body: "clip.mp4", msgtype: MsgType.Video });
        const vm = tearDownAfterTest(new EventPreviewViewModel({ cli, mxEvent }));

        await waitFor(() => expect(vm.getSnapshot().previewContent).toBeDefined());

        render(<>{vm.getSnapshot().previewContent}</>);

        expect(screen.getByText("Video:")).toBeInTheDocument();
        expect(screen.getByText("Video:").tagName).toBe("STRONG");
        expect(screen.getByText("clip.mp4")).toBeInTheDocument();
        expect(vm.getSnapshot().previewTooltip).toBeUndefined();
    });

    describe("round video notes", () => {
        const makeVideoEvent = (content: Record<string, unknown>): MatrixEvent =>
            mkEvent({
                event: true,
                type: EventType.RoomMessage,
                room: roomId,
                user: userId,
                content: { msgtype: MsgType.Video, body: "Video message.mp4", url: "mxc://server/note", ...content },
            });

        it.each(["org.interferolog.circle", "m.circle"])(
            "names a note marked with %s a video message, without the Video: prefix",
            async (key) => {
                const vm = tearDownAfterTest(
                    new EventPreviewViewModel({ cli, mxEvent: makeVideoEvent({ [key]: true }) }),
                );

                await waitFor(() => expect(vm.getSnapshot().previewContent).toBeDefined());

                expect(vm.getSnapshot()).toMatchObject({
                    previewContent: "Video message",
                    previewTooltip: "Video message",
                });
            },
        );

        it.each(["org.interferolog.circle", "m.circle"])(
            "keeps the prefixed file name of a video with %s false",
            async (key) => {
                const vm = tearDownAfterTest(
                    new EventPreviewViewModel({ cli, mxEvent: makeVideoEvent({ [key]: false }) }),
                );

                await waitFor(() => expect(vm.getSnapshot().previewContent).toBeDefined());
                render(<>{vm.getSnapshot().previewContent}</>);

                expect(screen.getByText("Video:").tagName).toBe("STRONG");
                expect(screen.getByText("Video message.mp4")).toBeInTheDocument();
            },
        );

        it("keeps the prefixed file name of a picture marked as a circle, which isn't a note", async () => {
            const mxEvent = makeVideoEvent({
                "msgtype": MsgType.Image,
                "body": "photo.jpg",
                "org.interferolog.circle": true,
            });
            const vm = tearDownAfterTest(new EventPreviewViewModel({ cli, mxEvent }));

            await waitFor(() => expect(vm.getSnapshot().previewContent).toBeDefined());
            render(<>{vm.getSnapshot().previewContent}</>);

            expect(screen.getByText("Image:").tagName).toBe("STRONG");
            expect(screen.getByText("photo.jpg")).toBeInTheDocument();
        });
    });

    it("updates the preview when the event is replaced", async () => {
        const mxEvent = makeMessageEvent({ body: "Original" });
        const vm = tearDownAfterTest(new EventPreviewViewModel({ cli, mxEvent }));

        await waitFor(() => expect(vm.getSnapshot().previewContent).toBe("Original"));

        const replacementEvent = new MatrixEvent({
            type: EventType.RoomMessage,
            room_id: roomId,
            sender: userId,
            content: {
                "body": "Edited",
                "msgtype": MsgType.Text,
                "m.new_content": {
                    body: "Edited",
                    msgtype: MsgType.Text,
                },
                "m.relates_to": {
                    rel_type: "m.replace",
                    event_id: mxEvent.getId(),
                },
            },
        });

        mxEvent.makeReplaced(replacementEvent);

        await waitFor(() => expect(vm.getSnapshot().previewContent).toBe("Edited"));
    });

    it("hides the preview when the event is redacted", async () => {
        const room = new Room(roomId, cli, userId);
        vi.mocked(cli.getRoom).mockReturnValue(room);
        const mxEvent = makeMessageEvent({ body: "Secret" });
        await room.addLiveEvents([mxEvent], { addToState: false });
        const vm = tearDownAfterTest(new EventPreviewViewModel({ cli, mxEvent }));

        await waitFor(() => expect(vm.getSnapshot().previewContent).toBe("Secret"));

        const redaction = new MatrixEvent({
            type: EventType.RoomRedaction,
            room_id: roomId,
            sender: userId,
            redacts: mxEvent.getId(),
            content: {},
        });
        room.tryApplyRedaction(redaction);

        await waitFor(() => expect(vm.getSnapshot().isVisible).toBe(false));
        expect(vm.getSnapshot().previewContent).toBeUndefined();
    });

    it("skips unchanged setter inputs and updates for a different event", async () => {
        const originalEvent = makeMessageEvent({ body: "Original" });
        const updatedEvent = makeMessageEvent({ body: "Updated" });
        const vm = tearDownAfterTest(new EventPreviewViewModel({ cli, mxEvent: originalEvent }));
        const listener = vi.fn();

        await waitFor(() => expect(vm.getSnapshot().previewContent).toBe("Original"));
        decryptEventIfNeeded.mockClear();
        vm.subscribe(listener);

        vm.setEvent(originalEvent);
        vm.setClient(cli);

        expect(listener).not.toHaveBeenCalled();
        expect(decryptEventIfNeeded).not.toHaveBeenCalled();

        vm.setEvent(updatedEvent);

        await waitFor(() => expect(vm.getSnapshot().previewContent).toBe("Updated"));

        expect(listener).toHaveBeenCalledTimes(1);
    });

    it("removes event listeners when disposed", async () => {
        const mxEvent = makeMessageEvent({ body: "Original" });
        const vm = new EventPreviewViewModel({ cli, mxEvent });
        const listener = vi.fn();

        await waitFor(() => expect(vm.getSnapshot().previewContent).toBe("Original"));
        decryptEventIfNeeded.mockClear();
        vm.subscribe(listener);
        vm.dispose();

        const replacementEvent = new MatrixEvent({
            type: EventType.RoomMessage,
            room_id: roomId,
            sender: userId,
            content: {
                "body": "Edited",
                "msgtype": MsgType.Text,
                "m.new_content": {
                    body: "Edited",
                    msgtype: MsgType.Text,
                },
                "m.relates_to": {
                    rel_type: "m.replace",
                    event_id: mxEvent.getId(),
                },
            },
        });

        mxEvent.makeReplaced(replacementEvent);

        expect(listener).not.toHaveBeenCalled();
        expect(decryptEventIfNeeded).not.toHaveBeenCalled();
        expect(vm.getSnapshot().previewContent).toBe("Original");
    });
});
