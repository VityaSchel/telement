/*
Copyright 2024 New Vector Ltd.
Copyright 2022 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, it, expect, beforeEach, afterEach, afterAll, vi, type MockInstance } from "vitest";
import { act, fireEvent, render, type RenderResult, screen, waitFor, within } from "test-utils-rtl";
import {
    EventStatus,
    MatrixEvent,
    Room,
    PendingEventOrdering,
    type BeaconIdentifier,
    Beacon,
    getBeaconInfoIdentifier,
    EventType,
    FeatureSupport,
    Thread,
    M_POLL_KIND_DISCLOSED,
    EventTimeline,
    RelationType,
    type Relations,
} from "matrix-js-sdk/src/matrix";
import { PollStartEvent } from "matrix-js-sdk/src/extensible_events_v1/PollStartEvent";
import userEvent from "@testing-library/user-event";
import { makeBeaconEvent, makeBeaconInfoEvent, makeLocationEvent, stubClient } from "test-utils";
import { createMessageEventContent } from "test-utils/events";
import { copyPlainTextToClipboard } from "@element-hq/element-web-shared-utils";

import { MatrixClientPeg } from "../../../MatrixClientPeg";
import { type RoomContextType, TimelineRenderingType } from "../../../contexts/RoomContext";
import { canEditContent } from "../../../utils/EventUtils";
import { getSelectedText } from "../../../utils/strings";
import MessageContextMenu from "./MessageContextMenu";
import dispatcher from "../../../dispatcher/dispatcher";
import SettingsStore from "../../../settings/SettingsStore";
import { ReadPinsEventId } from "../right_panel/types";
import { Action } from "../../../dispatcher/actions";
import { ScopedRoomContextProvider } from "../../../contexts/ScopedRoomContext.tsx";
import {
    canCopyImageToClipboard,
    copyImageToClipboard,
} from "../../../telement/message-context-menu/copyImageToClipboard";
import { checkMediaSavingAllowed, saveMediaAs } from "../../../telement/media/saveMediaAs";
import Resend from "../../../Resend";
import { setMediaVisibility } from "../../../utils/media/mediaVisibility";
import { MediaPreviewValue } from "../../../@types/media_preview";
import * as recent from "../../../emojipicker/recent";
import { formatDate } from "../../../DateUtils";
import { type IReadReceiptProps } from "../rooms/EventTile";
import { toggleSavedGif } from "../../../telement/gifs/toggleSavedGif";
import { SAVED_GIFS_EVENT_TYPE } from "../../../telement/gifs";

vi.mock("../../../utils/strings", () => ({
    getSelectedText: vi.fn(),
}));
vi.mock("@element-hq/element-web-shared-utils", async () => ({
    ...(await vi.importActual("@element-hq/element-web-shared-utils")),
    copyPlainTextToClipboard: vi.fn(),
}));
vi.mock("../../../utils/EventUtils", async () => ({
    ...(await vi.importActual("../../../utils/EventUtils")),
    canEditContent: vi.fn(),
}));
vi.mock("../../../dispatcher/dispatcher");
vi.mock("../../../telement/message-context-menu/copyImageToClipboard", () => ({
    canCopyImageToClipboard: vi.fn(),
    copyImageToClipboard: vi.fn(),
}));
vi.mock("../../../telement/gifs/toggleSavedGif", () => ({ toggleSavedGif: vi.fn(() => Promise.resolve()) }));
vi.mock("../../../Resend", () => ({
    default: { resend: vi.fn(), removeFromQueue: vi.fn() },
}));
vi.mock("../../../utils/media/mediaVisibility", async () => ({
    ...(await vi.importActual("../../../utils/media/mediaVisibility")),
    setMediaVisibility: vi.fn(),
}));
vi.mock("../../../telement/media/saveMediaAs", () => ({
    checkMediaSavingAllowed: vi.fn(),
    saveMediaAs: vi.fn(),
}));
vi.mock("../../../emojipicker/recent", () => ({
    get: vi.fn(),
    add: vi.fn(),
}));

const roomId = "roomid";

describe("MessageContextMenu", () => {
    beforeEach(() => {
        stubClient();
        vi.mocked(recent.get).mockReturnValue([]);
    });

    afterEach(() => {
        vi.resetAllMocks();
    });

    it("does show copy link button when supplied a link", () => {
        const eventContent = createMessageEventContent("hello");
        const props = {
            link: "https://google.com/",
        };
        createMenuWithContent(eventContent, props);
        const copyLinkButton = document.querySelector('a[aria-label="Copy link"]');
        expect(copyLinkButton).toHaveAttribute("href", props.link);
    });

    it("does not show copy link button when not supplied a link", () => {
        const eventContent = createMessageEventContent("hello");
        createMenuWithContent(eventContent);
        const copyLinkButton = document.querySelector('a[aria-label="Copy link"]');
        expect(copyLinkButton).toBeFalsy();
    });

    describe("save as", () => {
        const fileContent = {
            msgtype: "m.file",
            body: "report.pdf",
            url: "mxc://server/report",
        };

        it.each([
            ["picture", { msgtype: "m.image", body: "photo.jpg", url: "mxc://server/photo" }],
            ["video", { msgtype: "m.video", body: "clip.mp4", url: "mxc://server/clip" }],
            [
                "video note",
                {
                    "msgtype": "m.video",
                    "body": "note.mp4",
                    "url": "mxc://server/note",
                    "org.interferolog.circle": true,
                },
            ],
            [
                "voice message",
                {
                    "msgtype": "m.audio",
                    "body": "voice.ogg",
                    "url": "mxc://server/voice",
                    "org.matrix.msc3245.voice": {},
                },
            ],
            ["file", fileContent],
        ])("saves the file of a %s", (_name, content) => {
            const onFinished = vi.fn();
            const mxEvent = new MatrixEvent({ type: EventType.RoomMessage, content });

            createMenu(mxEvent, { onFinished });
            fireEvent.click(screen.getByRole("menuitem", { name: "Save as…" }));

            expect(saveMediaAs).toHaveBeenCalledWith(mxEvent);
            expect(onFinished).toHaveBeenCalled();
        });

        it("saves the file of a sticker", () => {
            const mxEvent = new MatrixEvent({
                type: EventType.Sticker,
                content: { body: "cat", url: "mxc://server/cat", info: {} },
            });

            createMenu(mxEvent);

            expect(screen.getByRole("menuitem", { name: "Save as…" })).toBeInTheDocument();
        });

        it("is not offered for a message without a file", () => {
            createMenuWithContent(createMessageEventContent("hello"));

            expect(screen.queryByRole("menuitem", { name: "Save as…" })).toBeNull();
        });

        it("is not offered for a file that failed to send", () => {
            const mxEvent = new MatrixEvent({ type: EventType.RoomMessage, content: fileContent });

            createMenu(mxEvent);
            act(() => mxEvent.setStatus(EventStatus.NOT_SENT));

            expect(screen.queryByRole("menuitem", { name: "Save as…" })).toBeNull();
        });

        it("waits for a module to allow saving", async () => {
            const { promise, resolve } = Promise.withResolvers<boolean>();
            vi.mocked(checkMediaSavingAllowed).mockReturnValue(promise);

            createMenuWithContent(fileContent);
            expect(screen.queryByRole("menuitem", { name: "Save as…" })).toBeNull();

            resolve(true);
            expect(await screen.findByRole("menuitem", { name: "Save as…" })).toBeInTheDocument();
        });

        it("is not offered when a module refuses", async () => {
            const check = Promise.resolve(false);
            vi.mocked(checkMediaSavingAllowed).mockReturnValue(check);

            createMenuWithContent(fileContent);
            await check;

            expect(screen.queryByRole("menuitem", { name: "Save as…" })).toBeNull();
        });
    });

    describe("message pinning", () => {
        let room: Room;

        beforeEach(() => {
            room = makeDefaultRoom();

            vi.spyOn(SettingsStore, "getValue").mockReturnValue(true);
            vi.spyOn(
                room.getLiveTimeline().getState(EventTimeline.FORWARDS)!,
                "mayClientSendStateEvent",
            ).mockReturnValue(true);
        });

        afterAll(() => {
            vi.spyOn(SettingsStore, "getValue").mockRestore();
        });

        it("does not show pin option when user does not have rights to pin", () => {
            const eventContent = createMessageEventContent("hello");
            const event = new MatrixEvent({ type: EventType.RoomMessage, content: eventContent });

            // mock permission to disallow adding pinned messages to room
            vi.spyOn(
                room.getLiveTimeline().getState(EventTimeline.FORWARDS)!,
                "mayClientSendStateEvent",
            ).mockReturnValue(false);

            createMenu(event, { rightClick: true }, {}, undefined, room);

            expect(screen.queryByRole("menuitem", { name: "Pin" })).toBeFalsy();
        });

        it("does not show pin option for beacon_info event", () => {
            const deadBeaconEvent = makeBeaconInfoEvent("@alice:server.org", roomId, { isLive: false });

            createMenu(deadBeaconEvent, { rightClick: true }, {}, undefined, room);

            expect(screen.queryByRole("menuitem", { name: "Pin" })).toBeFalsy();
        });

        it("shows pin option when pinning feature is enabled", () => {
            const eventContent = createMessageEventContent("hello");
            const pinnableEvent = new MatrixEvent({
                type: EventType.RoomMessage,
                content: eventContent,
                room_id: roomId,
            });

            createMenu(pinnableEvent, { rightClick: true }, {}, undefined, room);

            expect(screen.getByRole("menuitem", { name: "Pin" })).toBeTruthy();
        });

        it("pins event on pin option click", async () => {
            const onFinished = vi.fn();
            const eventContent = createMessageEventContent("hello");
            const pinnableEvent = new MatrixEvent({
                type: EventType.RoomMessage,
                content: eventContent,
                room_id: roomId,
            });
            pinnableEvent.event.event_id = "!3";
            const client = MatrixClientPeg.safeGet();

            vi.spyOn(room.getLiveTimeline().getState(EventTimeline.FORWARDS)!, "getStateEvents").mockReturnValue({
                // @ts-ignore
                getContent: () => ({ pinned: ["!1", "!2"] }),
            });

            // mock read pins account data
            const pinsAccountData = new MatrixEvent({ content: { event_ids: ["!1", "!2"] } });
            vi.spyOn(room, "getAccountData").mockReturnValue(pinsAccountData);

            createMenu(pinnableEvent, { onFinished, rightClick: true }, {}, undefined, room);

            await userEvent.click(screen.getByRole("menuitem", { name: "Pin" }));

            // added to account data
            await waitFor(() =>
                expect(client.setRoomAccountData).toHaveBeenCalledWith(roomId, ReadPinsEventId, {
                    event_ids: [
                        // from account data
                        "!1",
                        "!2",
                        pinnableEvent.getId(),
                    ],
                }),
            );

            // add to room's pins
            await waitFor(() =>
                expect(client.sendStateEvent).toHaveBeenCalledWith(
                    roomId,
                    EventType.RoomPinnedEvents,
                    {
                        pinned: ["!1", "!2", pinnableEvent.getId()],
                    },
                    "",
                ),
            );

            expect(onFinished).toHaveBeenCalled();
        });

        it("unpins event on pin option click when event is pinned", async () => {
            const eventContent = createMessageEventContent("hello");
            const pinnableEvent = new MatrixEvent({
                type: EventType.RoomMessage,
                content: eventContent,
                room_id: roomId,
            });
            pinnableEvent.event.event_id = "!3";
            const client = MatrixClientPeg.safeGet();

            // make the event already pinned in the room
            const pinEvent = new MatrixEvent({
                type: EventType.RoomPinnedEvents,
                room_id: roomId,
                state_key: "",
                content: { pinned: [pinnableEvent.getId(), "!another-event"] },
            });
            room.getLiveTimeline().getState(EventTimeline.FORWARDS)!.setStateEvents([pinEvent]);

            // mock read pins account data
            const pinsAccountData = new MatrixEvent({ content: { event_ids: ["!1", "!2"] } });
            vi.spyOn(room, "getAccountData").mockReturnValue(pinsAccountData);

            createMenu(pinnableEvent, { rightClick: true }, {}, undefined, room);

            await userEvent.click(screen.getByRole("menuitem", { name: "Unpin" }));

            expect(client.setRoomAccountData).not.toHaveBeenCalled();

            // add to room's pins
            expect(client.sendStateEvent).toHaveBeenCalledWith(
                roomId,
                EventType.RoomPinnedEvents,
                // pinnableEvent's id removed, other pins intact
                { pinned: ["!another-event"] },
                "",
            );
        });
    });

    describe("message forwarding", () => {
        it("allows forwarding a room message", () => {
            const eventContent = createMessageEventContent("hello");
            createMenuWithContent(eventContent);
            expect(document.querySelector('li[aria-label="Forward"]')).toBeTruthy();
        });

        it("does not allow forwarding a poll", () => {
            const eventContent = PollStartEvent.from("why?", ["42"], M_POLL_KIND_DISCLOSED);
            createMenuWithContent(eventContent);
            expect(document.querySelector('li[aria-label="Forward"]')).toBeFalsy();
        });

        describe("forwarding beacons", () => {
            const aliceId = "@alice:server.org";

            it("does not allow forwarding a beacon that is not live", () => {
                const deadBeaconEvent = makeBeaconInfoEvent(aliceId, roomId, { isLive: false });
                const beacon = new Beacon(deadBeaconEvent);
                const beacons = new Map<BeaconIdentifier, Beacon>();
                beacons.set(getBeaconInfoIdentifier(deadBeaconEvent), beacon);
                createMenu(deadBeaconEvent, {}, {}, beacons);
                expect(document.querySelector('li[aria-label="Forward"]')).toBeFalsy();
            });

            it("does not allow forwarding a beacon that is not live but has a latestLocation", () => {
                const deadBeaconEvent = makeBeaconInfoEvent(aliceId, roomId, { isLive: false });
                const beaconLocation = makeBeaconEvent(aliceId, {
                    beaconInfoId: deadBeaconEvent.getId(),
                    geoUri: "geo:51,41",
                });
                const beacon = new Beacon(deadBeaconEvent);
                // @ts-ignore illegally set private prop
                beacon._latestLocationEvent = beaconLocation;
                const beacons = new Map<BeaconIdentifier, Beacon>();
                beacons.set(getBeaconInfoIdentifier(deadBeaconEvent), beacon);
                createMenu(deadBeaconEvent, {}, {}, beacons);
                expect(document.querySelector('li[aria-label="Forward"]')).toBeFalsy();
            });

            it("does not allow forwarding a live beacon that does not have a latestLocation", () => {
                const beaconEvent = makeBeaconInfoEvent(aliceId, roomId, { isLive: true });

                const beacon = new Beacon(beaconEvent);
                const beacons = new Map<BeaconIdentifier, Beacon>();
                beacons.set(getBeaconInfoIdentifier(beaconEvent), beacon);
                createMenu(beaconEvent, {}, {}, beacons);
                expect(document.querySelector('li[aria-label="Forward"]')).toBeFalsy();
            });

            it("allows forwarding a live beacon that has a location", () => {
                const liveBeaconEvent = makeBeaconInfoEvent(aliceId, roomId, { isLive: true });
                const beaconLocation = makeBeaconEvent(aliceId, {
                    beaconInfoId: liveBeaconEvent.getId(),
                    geoUri: "geo:51,41",
                });
                const beacon = new Beacon(liveBeaconEvent);
                // @ts-ignore illegally set private prop
                beacon._latestLocationEvent = beaconLocation;
                const beacons = new Map<BeaconIdentifier, Beacon>();
                beacons.set(getBeaconInfoIdentifier(liveBeaconEvent), beacon);
                createMenu(liveBeaconEvent, {}, {}, beacons);
                expect(document.querySelector('li[aria-label="Forward"]')).toBeTruthy();
            });

            it("opens forward dialog with correct event", () => {
                const dispatchSpy = vi.spyOn(dispatcher, "dispatch");
                const liveBeaconEvent = makeBeaconInfoEvent(aliceId, roomId, { isLive: true });
                const beaconLocation = makeBeaconEvent(aliceId, {
                    beaconInfoId: liveBeaconEvent.getId(),
                    geoUri: "geo:51,41",
                });
                const beacon = new Beacon(liveBeaconEvent);
                // @ts-ignore illegally set private prop
                beacon._latestLocationEvent = beaconLocation;
                const beacons = new Map<BeaconIdentifier, Beacon>();
                beacons.set(getBeaconInfoIdentifier(liveBeaconEvent), beacon);
                createMenu(liveBeaconEvent, {}, {}, beacons);

                fireEvent.click(document.querySelector('li[aria-label="Forward"]')!);

                // called with forwardableEvent, not beaconInfo event
                expect(dispatchSpy).toHaveBeenCalledWith(
                    expect.objectContaining({
                        event: beaconLocation,
                    }),
                );
            });
        });
    });

    describe("open as map link", () => {
        it("does not allow opening a plain message in open street maps", () => {
            const eventContent = createMessageEventContent("hello");
            createMenuWithContent(eventContent);
            expect(document.querySelector('a[aria-label="Open in OpenStreetMap"]')).toBeFalsy();
        });

        it("does not allow opening a beacon that does not have a shareable location event", () => {
            const deadBeaconEvent = makeBeaconInfoEvent("@alice", roomId, { isLive: false });
            const beacon = new Beacon(deadBeaconEvent);
            const beacons = new Map<BeaconIdentifier, Beacon>();
            beacons.set(getBeaconInfoIdentifier(deadBeaconEvent), beacon);
            createMenu(deadBeaconEvent, {}, {}, beacons);
            expect(document.querySelector('a[aria-label="Open in OpenStreetMap"]')).toBeFalsy();
        });

        it("allows opening a location event in open street map", () => {
            const locationEvent = makeLocationEvent("geo:50,50");
            createMenu(locationEvent);
            // exists with a href with the lat/lon from the location event
            expect(document.querySelector('a[aria-label="Open in OpenStreetMap"]')).toHaveAttribute(
                "href",
                "https://www.openstreetmap.org/?mlat=50&mlon=50#map=16/50/50",
            );
        });

        it("allows opening a beacon that has a shareable location event", () => {
            const liveBeaconEvent = makeBeaconInfoEvent("@alice", roomId, { isLive: true });
            const beaconLocation = makeBeaconEvent("@alice", {
                beaconInfoId: liveBeaconEvent.getId(),
                geoUri: "geo:51,41",
            });
            const beacon = new Beacon(liveBeaconEvent);
            // @ts-ignore illegally set private prop
            beacon._latestLocationEvent = beaconLocation;
            const beacons = new Map<BeaconIdentifier, Beacon>();
            beacons.set(getBeaconInfoIdentifier(liveBeaconEvent), beacon);
            createMenu(liveBeaconEvent, {}, {}, beacons);
            // exists with a href with the lat/lon from the location event
            expect(document.querySelector('a[aria-label="Open in OpenStreetMap"]')).toHaveAttribute(
                "href",
                "https://www.openstreetmap.org/?mlat=51&mlon=41#map=16/51/41",
            );
        });
    });

    describe("quote button", () => {
        beforeEach(() => {
            vi.clearAllMocks();
        });

        it("shows quote button when selection is inside one MTextBody and getSelectedText returns text", () => {
            vi.mocked(getSelectedText).mockReturnValue("quoted text");
            const isSelectionWithinSingleTextBody = vi
                .spyOn(MessageContextMenu.prototype as any, "isSelectionWithinSingleTextBody")
                .mockReturnValue(true);

            createRightClickMenuWithContent(createMessageEventContent("hello"));
            const quoteButton = document.querySelector('li[aria-label="Quote"]');
            expect(quoteButton).toBeTruthy();

            isSelectionWithinSingleTextBody.mockRestore();
        });

        it("does not show quote button when getSelectedText returns empty", () => {
            vi.mocked(getSelectedText).mockReturnValue("");
            const isSelectionWithinSingleTextBody = vi
                .spyOn(MessageContextMenu.prototype as any, "isSelectionWithinSingleTextBody")
                .mockReturnValue(true);

            createRightClickMenuWithContent(createMessageEventContent("hello"));
            const quoteButton = document.querySelector('li[aria-label="Quote"]');
            expect(quoteButton).toBeFalsy();

            isSelectionWithinSingleTextBody.mockRestore();
        });

        it("does not show quote button when selection is not inside one MTextBody", () => {
            vi.mocked(getSelectedText).mockReturnValue("quoted text");
            const isSelectionWithinSingleTextBody = vi
                .spyOn(MessageContextMenu.prototype as any, "isSelectionWithinSingleTextBody")
                .mockReturnValue(false);

            createRightClickMenuWithContent(createMessageEventContent("hello"));
            const quoteButton = document.querySelector('li[aria-label="Quote"]');
            expect(quoteButton).toBeFalsy();

            isSelectionWithinSingleTextBody.mockRestore();
        });

        it("dispatches ComposerInsert with quoted text when quote button is clicked", () => {
            vi.mocked(getSelectedText).mockReturnValue("line1\nline2");
            const dispatchSpy = vi.spyOn(dispatcher, "dispatch");
            const isSelectionWithinSingleTextBody = vi
                .spyOn(MessageContextMenu.prototype as any, "isSelectionWithinSingleTextBody")
                .mockReturnValue(true);

            createRightClickMenuWithContent(createMessageEventContent("hello"));
            const quoteButton = document.querySelector('li[aria-label="Quote"]')!;
            fireEvent.mouseDown(quoteButton);

            expect(dispatchSpy).toHaveBeenCalledWith(
                expect.objectContaining({
                    action: Action.ComposerInsert,
                    text: "\n> line1\n> line2\n\n ",
                }),
            );

            isSelectionWithinSingleTextBody.mockRestore();
        });

        it("does not show quote button when getSelectedText returns only whitespace", () => {
            vi.mocked(getSelectedText).mockReturnValue("   \n\t  "); // whitespace only
            const isSelectionWithinSingleTextBody = vi
                .spyOn(MessageContextMenu.prototype as any, "isSelectionWithinSingleTextBody")
                .mockReturnValue(true);

            createRightClickMenuWithContent(createMessageEventContent("hello"));
            const quoteButton = document.querySelector('li[aria-label="Quote"]');
            expect(quoteButton).toBeFalsy();

            isSelectionWithinSingleTextBody.mockRestore();
        });
    });

    describe("isSelectionWithinSingleTextBody", () => {
        let mockGetSelection: MockInstance;
        let contextMenuInstance: MessageContextMenu;

        beforeEach(() => {
            vi.clearAllMocks();

            mockGetSelection = vi.spyOn(window, "getSelection");

            const eventContent = createMessageEventContent("hello");
            const mxEvent = new MatrixEvent({ type: EventType.RoomMessage, content: eventContent });

            contextMenuInstance = new MessageContextMenu({
                mxEvent,
                onFinished: vi.fn(),
                rightClick: true,
            } as any);
        });

        afterEach(() => {
            mockGetSelection.mockRestore();
        });

        it("returns false when there is no selection", () => {
            mockGetSelection.mockReturnValue(null);

            const result = (contextMenuInstance as any).isSelectionWithinSingleTextBody();
            expect(result).toBe(false);
        });

        it("returns false when selection has no ranges", () => {
            mockGetSelection.mockReturnValue({
                rangeCount: 0,
                getRangeAt: vi.fn(),
            } as any);

            const result = (contextMenuInstance as any).isSelectionWithinSingleTextBody();
            expect(result).toBe(false);
        });

        it("returns true when selection is within a single mx_MTextBody element", () => {
            // Create a mock MTextBody element
            const textBodyElement = document.createElement("div");
            textBodyElement.classList.add("mx_MTextBody");

            // Create mock text nodes within the MTextBody
            const startTextNode = document.createTextNode("start");
            const endTextNode = document.createTextNode("end");
            textBodyElement.appendChild(startTextNode);
            textBodyElement.appendChild(endTextNode);

            // Create a mock range with the text nodes
            const mockRange = {
                startContainer: startTextNode,
                endContainer: endTextNode,
            } as unknown as Range;

            mockGetSelection.mockReturnValue({
                rangeCount: 1,
                getRangeAt: vi.fn().mockReturnValue(mockRange),
            } as any);

            const result = (contextMenuInstance as any).isSelectionWithinSingleTextBody();
            expect(result).toBe(true);
        });

        it("returns false when selection spans multiple mx_MTextBody elements", () => {
            // Create two different MTextBody elements
            const textBody1 = document.createElement("div");
            textBody1.classList.add("mx_MTextBody");
            const textBody2 = document.createElement("div");
            textBody2.classList.add("mx_MTextBody");

            const startTextNode = document.createTextNode("start");
            const endTextNode = document.createTextNode("end");
            textBody1.appendChild(startTextNode);
            textBody2.appendChild(endTextNode);

            // Create a mock range spanning different MTextBody elements
            const mockRange = {
                startContainer: startTextNode,
                endContainer: endTextNode,
            } as unknown as Range;

            mockGetSelection.mockReturnValue({
                rangeCount: 1,
                getRangeAt: vi.fn().mockReturnValue(mockRange),
            } as any);

            const result = (contextMenuInstance as any).isSelectionWithinSingleTextBody();
            expect(result).toBe(false);
        });

        it("returns false when selection is outside any mx_MTextBody element", () => {
            // Create regular div elements without mx_MTextBody class
            const regularDiv1 = document.createElement("div");
            const regularDiv2 = document.createElement("div");

            const startTextNode = document.createTextNode("start");
            const endTextNode = document.createTextNode("end");
            regularDiv1.appendChild(startTextNode);
            regularDiv2.appendChild(endTextNode);

            // Create a mock range outside MTextBody elements
            const mockRange = {
                startContainer: startTextNode,
                endContainer: endTextNode,
            } as unknown as Range;

            mockGetSelection.mockReturnValue({
                rangeCount: 1,
                getRangeAt: vi.fn().mockReturnValue(mockRange),
            } as any);

            const result = (contextMenuInstance as any).isSelectionWithinSingleTextBody();
            expect(result).toBe(false);
        });

        it("returns true when start and end are the same mx_MTextBody element", () => {
            const textBodyElement = document.createElement("div");
            textBodyElement.classList.add("mx_MTextBody");

            const textNode = document.createTextNode("same text");
            textBodyElement.appendChild(textNode);

            // Create a mock range within the same MTextBody element
            const mockRange = {
                startContainer: textNode,
                endContainer: textNode,
            } as unknown as Range;

            mockGetSelection.mockReturnValue({
                rangeCount: 1,
                getRangeAt: vi.fn().mockReturnValue(mockRange),
            } as any);

            const result = (contextMenuInstance as any).isSelectionWithinSingleTextBody();
            expect(result).toBe(true);
        });
    });

    describe("actions of the hover toolbar Element had", () => {
        it("offers to send a failed message again, or cancel it", () => {
            const mxEvent = new MatrixEvent({ type: EventType.RoomMessage, content: createMessageEventContent("hi") });
            createMenu(mxEvent, { rightClick: true });
            act(() => mxEvent.setStatus(EventStatus.NOT_SENT));
            // The menu reads the status when it renders
            const { unmount } = render(<MessageContextMenu mxEvent={mxEvent} onFinished={vi.fn()} rightClick={true} />);

            fireEvent.click(screen.getAllByRole("menuitem", { name: "Retry" }).at(-1)!);
            expect(Resend.resend).toHaveBeenCalledWith(MatrixClientPeg.safeGet(), mxEvent);
            fireEvent.click(screen.getAllByRole("menuitem", { name: "Cancel" }).at(-1)!);
            expect(Resend.removeFromQueue).toHaveBeenCalledWith(MatrixClientPeg.safeGet(), mxEvent);
            unmount();
        });

        it("offers to cancel a message that is still being sent, but not to send it again", () => {
            const mxEvent = new MatrixEvent({ type: EventType.RoomMessage, content: createMessageEventContent("hi") });
            mxEvent.setStatus(EventStatus.QUEUED);
            render(<MessageContextMenu mxEvent={mxEvent} onFinished={vi.fn()} rightClick={true} />);

            expect(screen.getByRole("menuitem", { name: "Cancel" })).toBeInTheDocument();
            expect(screen.queryByRole("menuitem", { name: "Retry" })).toBeNull();
        });

        it("offers neither for a sent message", () => {
            createRightClickMenuWithContent(createMessageEventContent("hi"));

            expect(screen.queryByRole("menuitem", { name: "Retry" })).toBeNull();
            expect(screen.queryByRole("menuitem", { name: "Cancel" })).toBeNull();
        });

        it("hides a picture that is shown", () => {
            const onFinished = vi.fn();
            vi.spyOn(SettingsStore, "getValue").mockImplementation((name) =>
                name === "mediaPreviewConfig"
                    ? ({ media_previews: MediaPreviewValue.On, invite_avatars: MediaPreviewValue.On } as never)
                    : null,
            );
            const mxEvent = new MatrixEvent({
                type: EventType.RoomMessage,
                room_id: roomId,
                content: { msgtype: "m.image", body: "cat.png", url: "mxc://server/cat" },
            });
            createMenu(mxEvent, { onFinished });

            fireEvent.click(screen.getByRole("menuitem", { name: "Hide" }));

            expect(setMediaVisibility).toHaveBeenCalledWith(mxEvent, false);
            expect(onFinished).toHaveBeenCalled();
        });

        it("expands and collapses quotes the tile can expand", () => {
            const onToggleQuoteExpanded = vi.fn();
            const reply = new MatrixEvent({
                type: EventType.RoomMessage,
                content: { "body": "hi", "msgtype": "m.text", "m.relates_to": { "m.in_reply_to": { event_id: "$q" } } },
            });
            const { unmount } = createMenu(reply, { isQuoteExpanded: false, onToggleQuoteExpanded });
            fireEvent.click(screen.getByRole("menuitem", { name: "Expand quotes" }));
            expect(onToggleQuoteExpanded).toHaveBeenCalledTimes(1);
            unmount();

            createMenu(reply, { isQuoteExpanded: true, onToggleQuoteExpanded });
            expect(screen.getByRole("menuitem", { name: "Collapse quotes" })).toBeInTheDocument();
        });

        it("doesn't offer to expand quotes that are short enough to show whole", () => {
            const reply = new MatrixEvent({
                type: EventType.RoomMessage,
                content: { "body": "hi", "msgtype": "m.text", "m.relates_to": { "m.in_reply_to": { event_id: "$q" } } },
            });
            createMenu(reply, { onToggleQuoteExpanded: vi.fn() });

            expect(screen.queryByRole("menuitem", { name: "Expand quotes" })).toBeNull();
        });

        it("opens the thread of a removed message", () => {
            Thread.hasServerSideSupport = FeatureSupport.Stable;
            const rootEvent = new MatrixEvent({ type: EventType.RoomMessage, event_id: "$root", unsigned: {} });
            vi.spyOn(rootEvent, "isRedacted").mockReturnValue(true);
            vi.spyOn(rootEvent, "getThread").mockReturnValue({ rootEvent } as unknown as Thread);
            createRightClickMenu(rootEvent, {
                timelineRenderingType: TimelineRenderingType.Room,
                canSendMessages: true,
            });

            fireEvent.click(screen.getByRole("menuitem", { name: "Reply in thread" }));

            expect(dispatcher.dispatch).toHaveBeenCalledWith(
                expect.objectContaining({ action: Action.ShowThread, rootEvent }),
            );
        });
    });

    describe("quick reactions", () => {
        const messageId = "$message";

        function createMessage(): MatrixEvent {
            return new MatrixEvent({
                type: EventType.RoomMessage,
                room_id: roomId,
                event_id: messageId,
                content: createMessageEventContent("hello"),
            });
        }

        /** The message's reactions, of which the user's own is a thumbs up. */
        function ownThumbsUp(): { reaction: MatrixEvent; reactions: Relations } {
            const userId = MatrixClientPeg.safeGet().getSafeUserId();
            const reaction = new MatrixEvent({
                type: EventType.Reaction,
                room_id: roomId,
                event_id: "$own",
                sender: userId,
                content: { "m.relates_to": { rel_type: RelationType.Annotation, event_id: messageId, key: "👍" } },
            });
            const reactions = {
                getAnnotationsBySender: () => ({ [userId]: new Set([reaction]) }),
            } as unknown as Relations;
            return { reaction, reactions };
        }

        function quickReactionKeys(): string[] {
            return screen.getAllByRole("menuitemcheckbox").map((item) => item.textContent!);
        }

        it("offers the six emoji the user reacts with most, then Telegram's, and a button to all reactions", () => {
            vi.mocked(recent.get).mockReturnValue(["🎉", "👍"]);

            createRightClickMenuWithContent(createMessageEventContent("hello"), { canReact: true });

            expect(recent.get).toHaveBeenCalledWith(6);
            expect(quickReactionKeys()).toEqual(["🎉", "👍", "❤️", "🔥", "🥰", "👏"]);
            const group = screen.getByRole("group", { name: "Quick reactions" });
            expect(group.lastElementChild).toBe(screen.getByRole("menuitem", { name: "React" }));
        });

        it("offers Telegram's reactions to a user who hasn't reacted yet", () => {
            createRightClickMenuWithContent(createMessageEventContent("hello"), { canReact: true });

            expect(quickReactionKeys()).toEqual(["👍", "❤️", "🔥", "🥰", "👏", "😁"]);
        });

        it("reacts with the chosen emoji, counts it as used and closes the menu", () => {
            const onFinished = vi.fn();
            const client = MatrixClientPeg.safeGet();

            createMenu(createMessage(), { rightClick: true, onFinished }, { canReact: true });
            fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "❤️" }));

            expect(client.sendEvent).toHaveBeenCalledWith(roomId, EventType.Reaction, {
                "m.relates_to": { rel_type: RelationType.Annotation, event_id: messageId, key: "❤️" },
            });
            expect(recent.add).toHaveBeenCalledWith("❤️");
            expect(dispatcher.dispatch).toHaveBeenCalledWith(
                expect.objectContaining({ action: Action.FocusAComposer }),
            );
            expect(onFinished).toHaveBeenCalled();
        });

        it("marks the user's own reaction, and removes it when it is chosen again", () => {
            const onFinished = vi.fn();
            const client = MatrixClientPeg.safeGet();
            const { reaction, reactions } = ownThumbsUp();

            createMenu(
                createMessage(),
                { rightClick: true, onFinished, reactions },
                { canReact: true, canSelfRedact: true },
            );
            const thumbsUp = screen.getByRole("menuitemcheckbox", { name: "👍" });
            expect(thumbsUp).toHaveAttribute("aria-checked", "true");
            expect(screen.getByRole("menuitemcheckbox", { name: "❤️" })).toHaveAttribute("aria-checked", "false");
            fireEvent.click(thumbsUp);

            expect(client.redactEvent).toHaveBeenCalledWith(roomId, reaction.getId());
            expect(client.sendEvent).not.toHaveBeenCalled();
            expect(recent.add).not.toHaveBeenCalled();
            expect(onFinished).toHaveBeenCalled();
        });

        it("doesn't let the user choose their own reaction when they cannot remove it", () => {
            const client = MatrixClientPeg.safeGet();
            const { reactions } = ownThumbsUp();

            createMenu(createMessage(), { rightClick: true, reactions }, { canReact: true, canSelfRedact: false });
            const thumbsUp = screen.getByRole("menuitemcheckbox", { name: "👍" });
            fireEvent.click(thumbsUp);

            expect(thumbsUp).toHaveAttribute("aria-disabled", "true");
            expect(client.redactEvent).not.toHaveBeenCalled();
        });

        it("opens the full picker in place of the quick reactions and hides the menu", async () => {
            createRightClickMenuWithContent(createMessageEventContent("hello"), { canReact: true });
            const group = screen.getByRole("group", { name: "Quick reactions" });
            vi.spyOn(group, "getBoundingClientRect").mockReturnValue(new DOMRect(120, 80, 232, 40));

            await userEvent.click(screen.getByRole("menuitem", { name: "React" }));

            const picker = (await screen.findByLabelText("Emoji picker")).closest(".mx_ContextualMenu_wrapper");
            expect(picker).toHaveStyle({ left: "120px", top: "80px" });
            expect(screen.getByTestId("mx_MessageContextMenu")).toHaveClass("mx_MessageQuickReactions_menu_hidden");
        });

        it("opens the full picker without its own, different, row of quick reactions", async () => {
            createRightClickMenuWithContent(createMessageEventContent("hello"), { canReact: true });

            await userEvent.click(screen.getByRole("menuitem", { name: "React" }));

            const picker = await screen.findByLabelText("Emoji picker");
            expect(within(picker).queryByRole("toolbar", { name: "Quick Reactions" })).toBeNull();
            expect(within(picker).queryByText("Quick Reactions")).toBeNull();
        });

        it("moves along the quick reactions with the left and right keys, and between them and the menu's items with up and down", () => {
            const onFinished = vi.fn();

            createRightClickMenuWithContent(createMessageEventContent("hello"), { canReact: true }, onFinished);
            const [first, second] = screen.getAllByRole("menuitemcheckbox");
            act(() => first.focus());

            fireEvent.keyDown(first, { key: "ArrowRight" });
            expect(second).toHaveFocus();
            fireEvent.keyDown(second, { key: "ArrowUp" });
            expect(second).toHaveFocus();
            fireEvent.keyDown(second, { key: "ArrowLeft" });
            expect(first).toHaveFocus();
            fireEvent.keyDown(first, { key: "ArrowLeft" });
            expect(first).toHaveFocus();
            fireEvent.keyDown(first, { key: "ArrowDown" });
            const copyText = screen.getByRole("menuitem", { name: "Copy text" });
            expect(copyText).toHaveFocus();
            fireEvent.keyDown(copyText, { key: "ArrowUp" });
            expect(screen.getByRole("menuitem", { name: "React" })).toHaveFocus();
            expect(onFinished).not.toHaveBeenCalled();
        });
    });

    describe("seen by", () => {
        const reader = (name: string, minute: number): IReadReceiptProps[] => [
            { userId: `@${name}:example.org`, roomMember: null, ts: new Date(2026, 10, 18, 19, minute).getTime() },
        ];
        const bob = reader("bob", 34);
        const carol = reader("carol", 30);
        const readers = [...bob, ...carol];

        const seenByItem = (): HTMLElement => screen.getByRole("menuitem", { name: "Seen by 2 people" });
        const menus = (): HTMLElement[] => screen.getAllByRole("menu");

        function openSubmenu(): HTMLElement {
            fireEvent.click(seenByItem());
            return menus().at(-1)!;
        }

        it("tops the menu with how many have read your message, and their faces at the item's end", () => {
            createMenuWithContent(createMessageEventContent("hello"), { rightClick: true, seenBy: readers });
            const [first] = within(menus()[0]).getAllByRole("menuitem");

            expect(first).toBe(seenByItem());
            expect(first).toHaveAttribute("aria-haspopup", "menu");
            expect(first).toHaveAttribute("aria-expanded", "false");
            expect(first.querySelectorAll(".mx_SeenByMenuItem_faces .mx_BaseAvatar")).toHaveLength(2);
        });

        it("shows the faces of the three latest readers only", () => {
            const four = [...reader("dan", 40), ...reader("eve", 39), ...bob, ...carol];
            createMenuWithContent(createMessageEventContent("hello"), { rightClick: true, seenBy: four });
            const faces = screen.getByRole("menuitem", { name: "Seen by 4 people" }).querySelectorAll(".mx_BaseAvatar");

            expect(faces).toHaveLength(3);
        });

        it.each([
            ["nobody else has read the message", []],
            ["the timeline doesn't say who has", undefined],
        ])("has no item when %s", (_name, seenBy) => {
            createMenuWithContent(createMessageEventContent("hello"), { rightClick: true, seenBy });

            expect(screen.queryByRole("menuitem", { name: /^Seen by/ })).not.toBeInTheDocument();
        });

        it("opens a submenu of the readers, most recent first, each with when they read it", () => {
            createMenuWithContent(createMessageEventContent("hello"), { rightClick: true, seenBy: readers });
            const submenu = openSubmenu();
            const rows = within(submenu).getAllByRole("menuitem");

            expect(menus()).toHaveLength(2);
            expect(seenByItem()).toHaveAttribute("aria-expanded", "true");
            expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual([
                "@bob:example.org",
                "@carol:example.org",
            ]);
            expect(rows[0]).toHaveTextContent(formatDate(new Date(bob[0].ts)));
            expect(rows[0].querySelector(".mx_BaseAvatar")).not.toBeNull();
        });

        it("opens the submenu on hover and closes it when the pointer moves to another item", () => {
            createMenuWithContent(createMessageEventContent("hello"), { rightClick: true, seenBy: readers });
            fireEvent.mouseEnter(seenByItem());

            expect(menus()).toHaveLength(2);

            fireEvent.pointerOver(screen.getByRole("menuitem", { name: "Copy text" }));

            expect(menus()).toHaveLength(1);
        });

        it("opens the submenu on the right arrow, which leaves the menu open", () => {
            const onFinished = vi.fn();
            createMenuWithContent(createMessageEventContent("hello"), {
                rightClick: true,
                seenBy: readers,
                onFinished,
            });
            fireEvent.keyDown(seenByItem(), { key: "ArrowRight" });

            expect(menus()).toHaveLength(2);
            expect(onFinished).not.toHaveBeenCalled();
        });

        it.each(["Escape", "ArrowLeft"])("closes only the submenu on %s", (key) => {
            const onFinished = vi.fn();
            createMenuWithContent(createMessageEventContent("hello"), {
                rightClick: true,
                seenBy: readers,
                onFinished,
            });
            const submenu = openSubmenu();
            fireEvent.keyDown(within(submenu).getAllByRole("menuitem")[0], { key });

            expect(menus()).toHaveLength(1);
            expect(onFinished).not.toHaveBeenCalled();
        });

        it("opens a reader's profile and closes the menu when they are chosen", () => {
            const onFinished = vi.fn();
            createMenuWithContent(createMessageEventContent("hello"), {
                rightClick: true,
                seenBy: readers,
                onFinished,
            });
            fireEvent.click(within(openSubmenu()).getByRole("menuitem", { name: "@carol:example.org" }));

            expect(dispatcher.dispatch).toHaveBeenCalledWith({
                action: Action.ViewUser,
                member: { userId: "@carol:example.org" },
                push: false,
            });
            expect(onFinished).toHaveBeenCalled();
        });
    });

    describe("copy text", () => {
        it("copies the whole text of a message and closes the menu", () => {
            const onFinished = vi.fn();

            createMenuWithContent(createMessageEventContent("hello world"), { rightClick: true, onFinished });
            fireEvent.click(screen.getByRole("menuitem", { name: "Copy text" }));

            expect(copyPlainTextToClipboard).toHaveBeenCalledWith("hello world");
            expect(onFinished).toHaveBeenCalled();
        });

        it("is offered in the message options menu too", () => {
            createMenuWithContent(createMessageEventContent("hello"));

            expect(screen.getByRole("menuitem", { name: "Copy text" })).toBeInTheDocument();
        });

        it("copies a file's caption", () => {
            createMenuWithContent({
                msgtype: "m.image",
                body: "A sunset",
                filename: "sunset.jpg",
                url: "mxc://server/sunset",
            });
            fireEvent.click(screen.getByRole("menuitem", { name: "Copy text" }));

            expect(copyPlainTextToClipboard).toHaveBeenCalledWith("A sunset");
        });

        it("is not offered for a file without a caption", () => {
            createMenuWithContent({ msgtype: "m.image", body: "sunset.jpg", url: "mxc://server/sunset" });

            expect(screen.queryByRole("menuitem", { name: "Copy text" })).toBeNull();
        });
    });

    describe("view source", () => {
        it("is offered in developer mode", () => {
            vi.spyOn(SettingsStore, "getValue").mockImplementation((name) => name === "developerMode");

            createRightClickMenuWithContent(createMessageEventContent("hello"));

            expect(screen.getByRole("menuitem", { name: "View source" })).toBeInTheDocument();
        });

        it("is not offered otherwise, as Telegram has no such item", () => {
            createRightClickMenuWithContent(createMessageEventContent("hello"));

            expect(screen.queryByRole("menuitem", { name: "View source" })).toBeNull();
        });
    });

    describe("GIFs", () => {
        const gif = {
            msgtype: "m.image",
            body: "GIF",
            url: "mxc://server/gif",
            info: { "mimetype": "image/gif", "size": 900, "w": 480, "h": 270, "org.matrix.msc4230.is_animated": true },
        };

        it("offers to save an animated picture to the user's GIFs, first among the picture's items", () => {
            vi.mocked(canCopyImageToClipboard).mockReturnValue(true);
            const onFinished = vi.fn();
            const mxEvent = new MatrixEvent({ type: EventType.RoomMessage, content: gif });

            createMenu(mxEvent, { rightClick: true, loadImage: vi.fn(), onFinished });
            const saveGif = screen.getByRole("menuitem", { name: "Save GIF" });
            expect(within(saveGif.parentElement!).getAllByRole("menuitem")[0]).toBe(saveGif);
            expect(saveGif.nextElementSibling).toHaveAccessibleName("Copy image");
            fireEvent.click(saveGif);

            expect(onFinished).toHaveBeenCalled();
            expect(toggleSavedGif).toHaveBeenCalledWith(MatrixClientPeg.safeGet(), mxEvent);
        });

        it("offers to remove a GIF the user saved", () => {
            const client = MatrixClientPeg.safeGet();
            vi.mocked(client.getAccountData).mockImplementation((type) =>
                type === SAVED_GIFS_EVENT_TYPE
                    ? new MatrixEvent({ type, content: { gifs: [{ url: gif.url, body: "GIF", info: gif.info }] } })
                    : undefined,
            );

            createMenuWithContent(gif);

            expect(screen.getByRole("menuitem", { name: "Remove from GIFs" })).toBeInTheDocument();
            expect(screen.queryByRole("menuitem", { name: "Save GIF" })).toBeNull();
        });

        it("is not offered for a picture that doesn't move", () => {
            createMenuWithContent({ ...gif, info: { mimetype: "image/jpeg", w: 480, h: 270 } });

            expect(screen.queryByRole("menuitem", { name: "Save GIF" })).toBeNull();
        });
    });

    describe("right click", () => {
        it("copy button does work as expected", () => {
            const text = "hello";
            const eventContent = createMessageEventContent(text);
            vi.mocked(getSelectedText).mockReturnValue(text);

            createRightClickMenuWithContent(eventContent);
            const copyButton = document.querySelector('li[aria-label="Copy"]')!;
            fireEvent.mouseDown(copyButton);
            expect(copyPlainTextToClipboard).toHaveBeenCalledWith(text);
        });

        it("copies the picture that was right-clicked", async () => {
            vi.mocked(canCopyImageToClipboard).mockReturnValue(true);
            const picture = Promise.resolve(new Blob(["picture"], { type: "image/png" }));
            const loadImage = vi.fn().mockReturnValue(picture);
            const onFinished = vi.fn();

            createMenuWithContent(createMessageEventContent("hello"), { rightClick: true, loadImage, onFinished });
            fireEvent.click(screen.getByRole("menuitem", { name: "Copy image" }));

            expect(loadImage).toHaveBeenCalledTimes(1);
            expect(copyImageToClipboard).toHaveBeenCalledWith(picture);
            expect(onFinished).toHaveBeenCalled();
        });

        it("does not offer to copy a picture when the browser cannot copy pictures", () => {
            vi.mocked(canCopyImageToClipboard).mockReturnValue(false);

            createMenuWithContent(createMessageEventContent("hello"), { rightClick: true, loadImage: vi.fn() });

            expect(screen.queryByRole("menuitem", { name: "Copy image" })).toBeNull();
        });

        it("does not offer to copy a picture when no picture was right-clicked", () => {
            vi.mocked(canCopyImageToClipboard).mockReturnValue(true);

            createRightClickMenuWithContent(createMessageEventContent("hello"));

            expect(screen.queryByRole("menuitem", { name: "Copy image" })).toBeNull();
        });

        it("copy button is not shown when there is nothing to copy", () => {
            const text = "hello";
            const eventContent = createMessageEventContent(text);
            vi.mocked(getSelectedText).mockReturnValue("");

            createRightClickMenuWithContent(eventContent);
            const copyButton = document.querySelector('li[aria-label="Copy"]');
            expect(copyButton).toBeFalsy();
        });

        it("offers to copy the selection rather than the whole text when text is selected", () => {
            vi.mocked(getSelectedText).mockReturnValue("hel");

            createRightClickMenuWithContent(createMessageEventContent("hello"));

            expect(screen.getByRole("menuitem", { name: "Copy" })).toBeInTheDocument();
            expect(screen.queryByRole("menuitem", { name: "Copy text" })).toBeNull();
        });

        it("shows edit button when we can edit", () => {
            const eventContent = createMessageEventContent("hello");
            vi.mocked(canEditContent).mockReturnValue(true);

            createRightClickMenuWithContent(eventContent);
            const editButton = document.querySelector('li[aria-label="Edit"]');
            expect(editButton).toBeTruthy();
        });

        it("does not show edit button when we cannot edit", () => {
            const eventContent = createMessageEventContent("hello");
            vi.mocked(canEditContent).mockReturnValue(false);

            createRightClickMenuWithContent(eventContent);
            const editButton = document.querySelector('li[aria-label="Edit"]');
            expect(editButton).toBeFalsy();
        });

        it("shows reply button when we can reply", () => {
            const eventContent = createMessageEventContent("hello");
            const context = {
                canSendMessages: true,
            };

            createRightClickMenuWithContent(eventContent, context);
            const replyButton = document.querySelector('li[aria-label="Reply"]');
            expect(replyButton).toBeTruthy();
        });

        it("does not show reply button when we cannot reply", () => {
            const eventContent = createMessageEventContent("hello");
            const context = {
                canSendMessages: true,
            };
            const unsentMessage = new MatrixEvent({ type: EventType.RoomMessage, content: eventContent });
            // queued messages are not actionable
            unsentMessage.setStatus(EventStatus.QUEUED);

            createMenu(unsentMessage, {}, context);
            const replyButton = document.querySelector('li[aria-label="Reply"]');
            expect(replyButton).toBeFalsy();
        });

        it("shows quick reactions above the menu's list, in place of the React item, when we can react", () => {
            createRightClickMenuWithContent(createMessageEventContent("hello"), { canReact: true });

            const quickReactions = screen.getByRole("group", { name: "Quick reactions" });
            const menu = screen.getByTestId("mx_MessageContextMenu");
            expect(menu).toHaveClass("mx_MessageQuickReactions_menu");
            expect(quickReactions.parentElement).toBe(menu);
            expect(quickReactions.nextElementSibling).toHaveClass("mx_IconizedContextMenu");
            expect(document.querySelector('.mx_IconizedContextMenu li[aria-label="React"]')).toBeNull();
        });

        it("opens the reaction picker in a menu rounded like the picker, without a chevron", async () => {
            createRightClickMenuWithContent(createMessageEventContent("hello"), { canReact: true });

            await userEvent.click(screen.getByRole("menuitem", { name: "React" }));

            const menu = (await screen.findByLabelText("Emoji picker")).closest(".mx_ContextualMenu");
            expect(menu).toHaveClass("mx_TelementEmojiPickerMenu");
            expect(menu).not.toHaveClass("mx_ContextualMenu_withChevron_left");
            expect(menu!.querySelector(":scope > .mx_ContextualMenu_chevron_left")).toBeNull();
        });

        it("does not show quick reactions when we cannot react", () => {
            createRightClickMenuWithContent(createMessageEventContent("hello"), { canReact: false });

            expect(screen.queryByRole("group", { name: "Quick reactions" })).toBeNull();
            expect(screen.queryByRole("menuitem", { name: "React" })).toBeNull();
            expect(screen.getByTestId("mx_MessageContextMenu")).not.toHaveClass("mx_MessageQuickReactions_menu");
        });

        it("shows view in room button when the event is a thread root", () => {
            const eventContent = createMessageEventContent("hello");
            const mxEvent = new MatrixEvent({ type: EventType.RoomMessage, content: eventContent });
            mxEvent.getThread = () =>
                ({
                    rootEvent: mxEvent,
                }) as Thread;
            const props = {
                rightClick: true,
            };
            const context = {
                timelineRenderingType: TimelineRenderingType.Thread,
            };

            createMenu(mxEvent, props, context);
            const reactButton = document.querySelector('li[aria-label="View in room"]');
            expect(reactButton).toBeTruthy();
        });

        it("does not show view in room button when the event is not a thread root", () => {
            const eventContent = createMessageEventContent("hello");

            createRightClickMenuWithContent(eventContent);
            const reactButton = document.querySelector('li[aria-label="View in room"]');
            expect(reactButton).toBeFalsy();
        });

        it("creates a new thread on reply in thread click", () => {
            const eventContent = createMessageEventContent("hello");
            const mxEvent = new MatrixEvent({ type: EventType.RoomMessage, content: eventContent });

            Thread.hasServerSideSupport = FeatureSupport.Stable;
            const context = {
                canSendMessages: true,
            };
            vi.spyOn(SettingsStore, "getValue").mockReturnValue(true);

            createRightClickMenu(mxEvent, context);

            const replyInThreadButton = document.querySelector('li[aria-label="Reply in thread"]')!;
            fireEvent.click(replyInThreadButton);

            expect(dispatcher.dispatch).toHaveBeenCalledWith({
                action: Action.ShowThread,
                rootEvent: mxEvent,
                push: false,
            });
        });
    });
});

function createRightClickMenuWithContent(
    eventContent: object,
    context?: Partial<RoomContextType>,
    onFinished?: () => void,
): RenderResult {
    return createMenuWithContent(eventContent, { rightClick: true, ...(onFinished && { onFinished }) }, context);
}

function createRightClickMenu(mxEvent: MatrixEvent, context?: Partial<RoomContextType>): RenderResult {
    return createMenu(mxEvent, { rightClick: true }, context);
}

function createMenuWithContent(
    eventContent: object,
    props?: Partial<MessageContextMenu["props"]>,
    context?: Partial<RoomContextType>,
): RenderResult {
    // XXX: We probably shouldn't be assuming all events are going to be message events, but considering this
    // test is for the Message context menu, it's a fairly safe assumption.
    const mxEvent = new MatrixEvent({ type: EventType.RoomMessage, content: eventContent });
    return createMenu(mxEvent, props, context);
}

function makeDefaultRoom(): Room {
    return new Room(roomId, MatrixClientPeg.safeGet(), "@user:example.com", {
        pendingEventOrdering: PendingEventOrdering.Detached,
    });
}

function createMenu(
    mxEvent: MatrixEvent,
    props?: Partial<MessageContextMenu["props"]>,
    context: Partial<RoomContextType> = {},
    beacons: Map<BeaconIdentifier, Beacon> = new Map(),
    room: Room = makeDefaultRoom(),
): RenderResult {
    const client = MatrixClientPeg.safeGet();

    // @ts-ignore illegally set private prop
    room.currentState.beacons = beacons;

    // The base case is that we have received the remote echo and have an eventId. No sending status.
    mxEvent.setStatus(null);

    client.getUserId = vi.fn().mockReturnValue("@user:example.com");
    client.getRoom = vi.fn().mockReturnValue(room);

    return render(
        <ScopedRoomContextProvider {...(context as RoomContextType)}>
            <MessageContextMenu mxEvent={mxEvent} onFinished={vi.fn()} {...props} />
        </ScopedRoomContextProvider>,
    );
}
