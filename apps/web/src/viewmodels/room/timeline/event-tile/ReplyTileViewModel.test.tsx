/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

// @vitest-environment happy-dom

import React from "react";
import { EventType, type MatrixClient, MatrixEvent, MsgType } from "matrix-js-sdk/src/matrix";
import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import { stubClient, tearDownAfterTest } from "test-utils";

import { FileBodyFactory, ReplyVideoBodyFactory } from "../../../../components/views/messages/MBodyFactory";
import { type IBodyProps } from "../../../../components/views/messages/IBodyProps";
import MImageReplyBody from "../../../../components/views/messages/MImageReplyBody";
import MVoiceMessageBody from "../../../../components/views/messages/MVoiceMessageBody";
import { VideoNoteQuoteFactory } from "../../../../telement/video-notes/VideoNoteQuoteFactory";
import { renderReplyTile } from "../../../../events/EventTileFactory";
import { getEventDisplayInfo } from "../../../../utils/EventRenderingUtils";
import { ReplyTileViewModel } from "./ReplyTileViewModel";
import dis from "../../../../dispatcher/dispatcher";
import { Action } from "../../../../dispatcher/actions";

type ReplyTileRenderProps = Parameters<typeof renderReplyTile>[0];
type ReplyTileBodyOverrides = NonNullable<ReplyTileRenderProps["overrideBodyTypes"]>;
type ReplyTileEventOverrides = NonNullable<ReplyTileRenderProps["overrideEventTypes"]>;

vi.mock("../../../../events/EventTileFactory", () => ({
    renderReplyTile: vi.fn(() => null),
}));

vi.mock("../../../../utils/EventRenderingUtils", () => ({
    getEventDisplayInfo: vi.fn(),
}));

describe("ReplyTileViewModel", () => {
    let cli: MatrixClient;

    const createEvent = ({
        msgtype = MsgType.Text,
        body = "Reply body",
        content = {},
    }: {
        msgtype?: MsgType;
        body?: string;
        content?: Record<string, unknown>;
    } = {}): MatrixEvent =>
        new MatrixEvent({
            type: EventType.RoomMessage,
            room_id: "!room:server",
            event_id: "$reply",
            sender: "@alice:server",
            content: {
                body,
                msgtype,
                ...content,
            },
        });

    const getReplyTileProps = (): ReplyTileRenderProps => {
        const calls = vi.mocked(renderReplyTile).mock.calls;
        expect(calls.length).toBeGreaterThan(0);
        return calls[calls.length - 1][0];
    };

    const getReplyTileOverrides = (): {
        overrideBodyTypes: ReplyTileBodyOverrides;
        overrideEventTypes: ReplyTileEventOverrides;
    } => {
        const { overrideBodyTypes, overrideEventTypes } = getReplyTileProps();
        expect(overrideBodyTypes).toBeDefined();
        expect(overrideEventTypes).toBeDefined();
        return {
            overrideBodyTypes: overrideBodyTypes!,
            overrideEventTypes: overrideEventTypes!,
        };
    };

    beforeEach(() => {
        cli = stubClient();
        vi.clearAllMocks();
        vi.mocked(getEventDisplayInfo).mockReturnValue({
            hasRenderer: true,
            hasRendererForReplyChain: true,
            isInfoMessage: false,
            hideSender: false,
            isBubbleMessage: false,
            isLeftAlignedBubbleMessage: false,
            noBubbleEvent: false,
            isSeeingThroughMessageHiddenForModeration: false,
            isAlignedBetweenBubbles: false,
        });
        vi.mocked(renderReplyTile).mockReturnValue(<span>Reply body</span>);
    });

    describe("jumping to the quoted message", () => {
        afterEach(() => {
            vi.mocked(dis.dispatch).mockRestore?.();
        });

        /** Clicks the reply's link, drawn in the message with the given event ID, or in the composer without one. */
        const clickReply = (replyingEventId?: string): void => {
            const container = document.createElement("li");
            if (replyingEventId) container.dataset.eventId = replyingEventId;
            const link = document.createElement("a");
            container.append(link);
            const vm = new ReplyTileViewModel({ mxEvent: createEvent(), cli });
            tearDownAfterTest(vm);
            vm.onClick({
                target: link,
                currentTarget: link,
                preventDefault: vi.fn(),
                shiftKey: false,
            } as unknown as React.MouseEvent<HTMLAnchorElement>);
        };

        it("tells the timeline to come back to the message holding the quote", () => {
            const dispatch = vi.spyOn(dis, "dispatch").mockImplementation(() => {});
            clickReply("$replying");

            expect(dispatch).toHaveBeenCalledWith({
                action: Action.ViewRoom,
                event_id: "$reply",
                highlighted: true,
                room_id: "!room:server",
                telement_jump_origin: { eventId: "$replying" },
            });
        });

        it("tells the timeline to come back to where it was read for the composer's quote", () => {
            const dispatch = vi.spyOn(dis, "dispatch").mockImplementation(() => {});
            clickReply();

            expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ telement_jump_origin: "readingPosition" }));
        });
    });

    it("renders regular text replies with the default reply body", () => {
        const mxEvent = createEvent();

        const vm = tearDownAfterTest(new ReplyTileViewModel({ mxEvent, cli }));

        const replyTileProps = getReplyTileProps();
        expect(replyTileProps.mxEvent).toBe(mxEvent);
        expect(Reflect.has(getReplyTileOverrides().overrideBodyTypes, MsgType.Text)).toBe(false);
        expect(vm.getSnapshot()).toMatchObject({
            href: "#",
            inline: false,
            info: false,
            body: <span>Reply body</span>,
        });
        expect(vm.getSnapshot().sender).toBeDefined();
    });

    it("renders video replies with the video body override", () => {
        const mxEvent = createEvent({
            msgtype: MsgType.Video,
            body: "video.mp4",
            content: {
                url: "mxc://server/video",
                info: {
                    mimetype: "video/mp4",
                    w: 640,
                    h: 360,
                },
            },
        });

        const vm = tearDownAfterTest(new ReplyTileViewModel({ mxEvent, cli }));

        expect(renderReplyTile).toHaveBeenCalledWith(
            expect.objectContaining({
                mxEvent,
                showUrlPreview: false,
                showHiddenEvents: false,
                maxImageHeight: 96,
                overrideBodyTypes: expect.objectContaining({
                    [MsgType.Video]: ReplyVideoBodyFactory,
                }),
            }),
            false,
        );
        expect(vm.getSnapshot()).toMatchObject({
            href: "#",
            inline: false,
            info: false,
        });
    });

    it.each(["org.interferolog.circle", "m.circle"])(
        "quotes a round video note marked with %s with the video note quote",
        (key) => {
            const mxEvent = createEvent({
                msgtype: MsgType.Video,
                body: "Video message.mp4",
                content: { url: "mxc://server/note", [key]: true },
            });

            tearDownAfterTest(new ReplyTileViewModel({ mxEvent, cli }));

            expect(getReplyTileOverrides().overrideBodyTypes[MsgType.Video]).toBe(VideoNoteQuoteFactory);
        },
    );

    it.each([
        ["a video with the flag false", MsgType.Video, { "org.interferolog.circle": false, "m.circle": false }],
        ["a picture with the flag, which isn't a note", MsgType.Image, { "org.interferolog.circle": true }],
    ])("quotes %s as before", (_name, msgtype, content) => {
        tearDownAfterTest(new ReplyTileViewModel({ mxEvent: createEvent({ msgtype, content }), cli }));

        const { overrideBodyTypes } = getReplyTileOverrides();
        expect(overrideBodyTypes[MsgType.Video]).toBe(ReplyVideoBodyFactory);
        expect(overrideBodyTypes[MsgType.Image]).toBe(MImageReplyBody);
    });

    it("renders media replies with reply-specific body overrides", () => {
        const audioEvent = createEvent({ msgtype: MsgType.Audio, body: "audio.ogg" });

        tearDownAfterTest(new ReplyTileViewModel({ mxEvent: audioEvent, cli }));

        const { overrideBodyTypes, overrideEventTypes } = getReplyTileOverrides();
        expect(overrideBodyTypes).toMatchObject({
            [MsgType.Image]: MImageReplyBody,
            [MsgType.Video]: ReplyVideoBodyFactory,
        });
        expect(overrideEventTypes).toMatchObject({
            [EventType.Sticker]: MImageReplyBody,
        });

        const audioOverride = overrideBodyTypes[MsgType.Audio];
        expect(audioOverride).not.toBe(MVoiceMessageBody);

        const audioBody = (audioOverride as (props: IBodyProps) => React.ReactNode)({
            mxEvent: audioEvent,
        } as IBodyProps);
        if (!React.isValidElement(audioBody)) {
            throw new Error("Expected audio override to render a file body element");
        }
        expect(audioBody.type).toBe(FileBodyFactory);
    });

    it("renders voice replies with the voice body override", () => {
        const voiceEvent = createEvent({
            msgtype: MsgType.Audio,
            body: "voice.ogg",
            content: {
                "org.matrix.msc3245.voice": true,
            },
        });

        tearDownAfterTest(new ReplyTileViewModel({ mxEvent: voiceEvent, cli }));

        expect(getReplyTileOverrides().overrideBodyTypes[MsgType.Audio]).toBe(MVoiceMessageBody);
    });

    it("marks emote replies as inline and omits the sender profile", () => {
        const vm = new ReplyTileViewModel({
            mxEvent: createEvent({ msgtype: MsgType.Emote, body: "waves" }),
            cli,
        });
        tearDownAfterTest(vm);

        expect(vm.getSnapshot().inline).toBe(true);
        expect(vm.getSnapshot().sender?.profileViewModel).toBeUndefined();
    });
});
