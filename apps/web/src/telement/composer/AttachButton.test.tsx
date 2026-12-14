/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React, { type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "test-utils-rtl";
import { type UploadButton } from "@element-hq/web-shared-components";
import { type MatrixEvent, type Room, RoomMember } from "matrix-js-sdk/src/matrix";
import { createTestClient, mkMessage, mkStubRoom, stubClient } from "test-utils";

import MatrixClientContext from "../../contexts/MatrixClientContext";
import { ScopedRoomContextProvider } from "../../contexts/ScopedRoomContext";
import { type RoomContextType, TimelineRenderingType } from "../../contexts/RoomContext";
import { RoomUploadContextProvider } from "../../viewmodels/room/RoomUploadViewModel";
import { AttachMenuOption } from "../../viewmodels/telement/composer/AttachMenuViewModel";
import ContentMessages from "../../ContentMessages";
import Modal from "../../Modal";
import ErrorDialog from "../../components/views/dialogs/ErrorDialog";
import { AttachButton } from "./AttachButton";

/** The menu option the stand-in for the shared button selects when clicked. */
const menuOption = vi.hoisted(() => ({ type: "" }));

// Radix places the menu with the browser's layout, which happy-dom doesn't have, so this checks what the paperclip asks
// of the shared button; UploadButton's own tests check that the menu follows it.
vi.mock("@element-hq/web-shared-components", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@element-hq/web-shared-components")>()),
    UploadButton: ({ vm, menuAlign, menuClassName }: ComponentProps<typeof UploadButton>) => (
        <button
            data-menu-align={menuAlign}
            data-menu-class={menuClassName}
            onClick={() => vm.onUploadOptionSelected(menuOption.type)}
        >
            Attachment
        </button>
    ),
}));

const LocationShareMenu = vi.hoisted(() => vi.fn((_props: { replyToEvent?: MatrixEvent }) => null));
vi.mock("../../components/views/location/LocationShareMenu", () => ({ default: LocationShareMenu }));

describe("AttachButton", () => {
    stubClient();
    const client = createTestClient();

    function renderButton(props: Partial<ComponentProps<typeof AttachButton>> = {}): Room {
        const room = mkStubRoom("!room:server", "Room", client);
        vi.mocked(room.getMember).mockReturnValue(new RoomMember(room.roomId, client.getSafeUserId()));
        const roomContext = {
            room,
            timelineRenderingType: TimelineRenderingType.Room,
        } satisfies Partial<RoomContextType> as RoomContextType;

        render(
            <MatrixClientContext.Provider value={client}>
                <ScopedRoomContextProvider {...roomContext}>
                    <RoomUploadContextProvider>
                        <AttachButton room={room} showPolls showLocation {...props} />
                    </RoomUploadContextProvider>
                </ScopedRoomContextProvider>
            </MatrixClientContext.Provider>,
        );
        return room;
    }

    beforeEach(() => {
        menuOption.type = AttachMenuOption.Location;
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("opens its menu from the paperclip's start, over the timeline, with the class that lifts it off the composer", () => {
        renderButton();

        const button = screen.getByRole("button", { name: "Attachment" });
        expect(button).toHaveAttribute("data-menu-align", "start");
        expect(button).toHaveAttribute("data-menu-class", "mx_AttachMenu");
    });

    it("shares a location as a reply to the message the composer replies to", () => {
        const replyToEvent = mkMessage({ event: true, room: "!room:server", user: "@bob:server", msg: "Where?" });
        renderButton({ replyToEvent });

        fireEvent.click(screen.getByRole("button", { name: "Attachment" }));

        expect(LocationShareMenu.mock.lastCall![0].replyToEvent).toBe(replyToEvent);
    });

    it("uploads the photos and videos picked, clearing the picker so they can be picked again", () => {
        const send = vi.spyOn(ContentMessages.sharedInstance(), "sendContentListToRoom").mockResolvedValue(undefined);
        const setValue = vi.spyOn(HTMLInputElement.prototype, "value", "set");
        renderButton();
        const input = screen.getByTestId("telement-photo-or-video-input");
        const openPicker = vi.fn();
        input.addEventListener("click", openPicker);
        setValue.mockClear();

        menuOption.type = AttachMenuOption.PhotoOrVideo;
        fireEvent.click(screen.getByRole("button", { name: "Attachment" }));
        expect(openPicker).toHaveBeenCalledOnce();
        expect(setValue).toHaveBeenCalledExactlyOnceWith("");
        expect(setValue.mock.contexts).toEqual([input]);

        const photo = new File(["photo"], "photo.png", { type: "image/png" });
        fireEvent.change(input, { target: { files: [photo] } });

        expect(send).toHaveBeenCalledOnce();
        expect(send.mock.lastCall![0]).toEqual([photo]);
        expect(send.mock.lastCall![1]).toBe("!room:server");
    });

    it("says so when polls can't be started in the room", () => {
        const createDialog = vi.spyOn(Modal, "createDialog").mockReturnValue({
            finished: Promise.resolve([]),
            close: vi.fn(),
        } as never);
        const room = renderButton();
        vi.mocked(room.currentState.maySendEvent).mockReturnValue(false);

        menuOption.type = AttachMenuOption.Poll;
        fireEvent.click(screen.getByRole("button", { name: "Attachment" }));

        expect(createDialog).toHaveBeenCalledExactlyOnceWith(
            ErrorDialog,
            expect.objectContaining({ title: "Permission Required" }),
        );
    });
});
