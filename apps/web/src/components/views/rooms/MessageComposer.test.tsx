/*
Copyright 2024 New Vector Ltd.
Copyright 2022 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "test-utils-rtl";
import { MatrixEvent, RoomMember } from "matrix-js-sdk/src/matrix";
import userEvent from "@testing-library/user-event";
import { initOnce } from "@vector-im/matrix-wysiwyg";
import {
    clearAllModals,
    createTestClient,
    flushPromises,
    mkEvent,
    mkStubRoom,
    mockPlatformPeg,
    stubClient,
} from "test-utils";
import { addTextToComposer, addTextToComposerRTL } from "./__mocks__/composer.ts";

import MessageComposer from "./MessageComposer";
import MatrixClientContext from "../../../contexts/MatrixClientContext";
import { MatrixClientPeg } from "../../../MatrixClientPeg";
import ResizeNotifier from "../../../utils/ResizeNotifier";
import { RoomPermalinkCreator } from "../../../utils/permalinks/Permalinks";
import SettingsStore from "../../../settings/SettingsStore";
import { SettingLevel } from "../../../settings/SettingLevel";
import dis from "../../../dispatcher/dispatcher";
import UIStore from "../../../stores/UIStore";
import { Action } from "../../../dispatcher/actions";
import { ScopedRoomContextProvider } from "../../../contexts/ScopedRoomContext.tsx";
import { TimelineRenderingType, type RoomContextType } from "../../../contexts/RoomContext.ts";
import { RoomUploadContextProvider } from "../../../viewmodels/room/RoomUploadViewModel.tsx";
import { SDKContext } from "../../../contexts/SDKContext.ts";
import { SDKContextClass } from "../../../contexts/SDKContextClass.ts";
import { onDraftChanged } from "../../../telement/room-list/roomDrafts";
import { getComposerReply } from "../../../telement/composer/composerReplies";
import { sendSticker } from "../../../telement/stickers/sendSticker";
import { FAVORITE_STICKERS_EVENT_TYPE } from "../../../telement/stickers/stickerCollections";

vi.mock("../../../telement/stickers/sendSticker", () => ({ sendSticker: vi.fn(() => Promise.resolve({})) }));

const openAttachmentMenu = async (): Promise<void> => {
    await userEvent.click(screen.getByRole("button", { name: "Attachment" }));
};

beforeAll(initOnce, 10000);

describe("MessageComposer", () => {
    stubClient();
    const cli = createTestClient();

    beforeEach(() => {
        mockPlatformPeg();
    });

    afterEach(async () => {
        await clearAllModals();
        vi.useRealTimers();

        // restore settings
        await act(async () => {
            await Promise.all(
                (["MessageComposerInput.showPollsButton", "feature_wysiwyg_composer"] as const).map((setting) =>
                    SettingsStore.setValue(setting, null, SettingLevel.DEVICE, SettingsStore.getDefaultValue(setting)),
                ),
            );
        });
    });

    it("wysiwyg correctly persists state to and from localStorage", async () => {
        const room = mkStubRoom("!roomId:server", "Room 1", cli);
        const messageText = "Test Text";
        await SettingsStore.setValue("feature_wysiwyg_composer", null, SettingLevel.DEVICE, true);
        const { renderResult, rawComponent } = wrapAndRender({ room });
        const { unmount } = renderResult;

        await flushPromises();

        const key = `mx_wysiwyg_state_${room.roomId}`;
        const onDraft = vi.fn();
        const stopListening = onDraftChanged(room.roomId, onDraft);

        await userEvent.click(await screen.findByRole("textbox"));
        fireEvent.input(screen.getByRole("textbox"), {
            data: messageText,
            inputType: "insertText",
        });

        await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent(messageText));

        // Wait for event dispatch to happen
        await flushPromises();

        // assert there is state persisted
        expect(localStorage.getItem(key)).toBeNull();

        // ensure the right state was persisted to localStorage
        unmount();

        // assert the persisted state
        expect(JSON.parse(localStorage.getItem(key)!)).toStrictEqual({
            content: messageText,
            isRichText: true,
        });
        stopListening();
        expect(onDraft).toHaveBeenCalledTimes(1);

        // ensure the correct state is re-loaded
        render(rawComponent);
        await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent(messageText));
    }, 10000);

    describe("for a Room", () => {
        const room = mkStubRoom("!roomId:server", "Room 1", cli);

        it("Renders a SendMessageComposer and the composer buttons by default", () => {
            wrapAndRender({ room });
            expect(screen.getByLabelText("Write a message…")).toBeInTheDocument();
            expect(screen.getByRole("button", { name: "Attachment" })).toBeInTheDocument();
            expect(screen.getByRole("button", { name: "Emoji" })).toBeInTheDocument();
        });

        it("Does not render a SendMessageComposer or the composer buttons when user has no permission", () => {
            wrapAndRender({ room }, false);
            expect(screen.queryByLabelText("Write a message…")).not.toBeInTheDocument();
            expect(screen.queryByRole("button", { name: "Attachment" })).not.toBeInTheDocument();
            expect(screen.getByText("You do not have permission to post to this room")).toBeInTheDocument();
        });

        it("Does not render a SendMessageComposer or the composer buttons when room is tombstoned", () => {
            wrapAndRender(
                { room },
                true,
                false,
                mkEvent({
                    event: true,
                    type: "m.room.tombstone",
                    room: room.roomId,
                    user: "@user1:server",
                    skey: "",
                    content: {},
                    ts: Date.now(),
                }),
            );

            expect(screen.queryByLabelText("Write a message…")).not.toBeInTheDocument();
            expect(screen.getByText("This room has been replaced and is no longer active.")).toBeInTheDocument();
        });

        it("tells which message it replies to, so that stickers sent from a pack's preview reply to it too", () => {
            const reply = mkEvent({
                event: true,
                type: "m.room.message",
                room: room.roomId,
                user: "@a:server",
                content: {},
            });
            const { renderResult } = wrapAndRender({ room, replyToEvent: reply });
            expect(getComposerReply(room.roomId)).toBe(reply);

            renderResult.unmount();
            expect(getComposerReply(room.roomId)).toBeUndefined();
        });

        describe("when receiving a »reply_to_event«", () => {
            let roomContext: RoomContextType;
            let resizeNotifier: ResizeNotifier;

            beforeEach(() => {
                vi.useFakeTimers();
                resizeNotifier = {
                    notifyTimelineHeightChanged: vi.fn(),
                } as unknown as ResizeNotifier;
                roomContext = wrapAndRender({
                    room,
                    resizeNotifier,
                }).roomContext;
            });

            it("should call notifyTimelineHeightChanged() for the same context", () => {
                dis.dispatch({
                    action: "reply_to_event",
                    context: roomContext.timelineRenderingType,
                });

                vi.advanceTimersByTime(150);
                expect(resizeNotifier.notifyTimelineHeightChanged).toHaveBeenCalled();
            });

            it("should not call notifyTimelineHeightChanged() for a different context", () => {
                dis.dispatch({
                    action: "reply_to_event",
                    context: "test",
                });

                vi.advanceTimersByTime(150);
                expect(resizeNotifier.notifyTimelineHeightChanged).not.toHaveBeenCalled();
            });
        });

        // test menu item display depending on settings
        [
            {
                setting: "MessageComposerInput.showPollsButton" as const,
                itemLabel: "Poll",
            },
        ].forEach(({ setting, itemLabel }) => {
            [true, false].forEach((value: boolean) => {
                describe(`when ${setting} = ${value}`, () => {
                    beforeEach(async () => {
                        await act(() => SettingsStore.setValue(setting, null, SettingLevel.DEVICE, value));
                        wrapAndRender({ room });
                        await openAttachmentMenu();
                    });

                    it(`should${value ? "" : " not"} display the menu item`, () => {
                        if (value) {
                            expect(screen.getByRole("menuitem", { name: itemLabel })).toBeInTheDocument();
                        } else {
                            expect(screen.queryByRole("menuitem", { name: itemLabel })).not.toBeInTheDocument();
                        }
                    });

                    describe(`and setting ${setting} to ${!value}`, () => {
                        beforeEach(async () => {
                            // simulate settings update
                            await act(async () => {
                                await SettingsStore.setValue(setting, null, SettingLevel.DEVICE, !value);
                                dis.dispatch(
                                    {
                                        action: Action.SettingUpdated,
                                        settingName: setting,
                                        newValue: !value,
                                    },
                                    true,
                                );
                            });
                        });

                        it(`should${!value || "not"} display the menu item`, () => {
                            if (!value) {
                                expect(screen.getByRole("menuitem", { name: itemLabel })).toBeInTheDocument();
                            } else {
                                expect(screen.queryByRole("menuitem", { name: itemLabel })).not.toBeInTheDocument();
                            }
                        });
                    });
                });
            });
        });

        it("should offer the Emoji and Stickers tabs in the emoji drawer", async () => {
            wrapAndRender({ room });
            await userEvent.click(screen.getByRole("button", { name: "Emoji" }));
            expect(screen.getByRole("tab", { name: "Emoji" })).toBeInTheDocument();
            expect(screen.getByRole("tab", { name: "Stickers" })).toBeInTheDocument();
        });

        it("should open the emoji drawer 8px above the composer, as the autocomplete floats", async () => {
            const { renderResult, rawComponent } = wrapAndRender({ room });
            const composer = screen.getByRole("region", { name: "Message composer" });
            vi.spyOn(composer, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 600, 800, 60));
            // The composer measures itself when it renders
            renderResult.rerender(rawComponent);

            await userEvent.click(screen.getByRole("button", { name: "Emoji" }));

            const drawer = screen
                .getByRole("tab", { name: "Emoji" })
                .closest<HTMLElement>(".mx_ContextualMenu_wrapper")!;
            expect(drawer.style.bottom).toBe(`${UIStore.instance.windowHeight - 600 + 8}px`);
        });

        describe("the room's shortcut for switching voice and video messages", () => {
            afterEach(async () => {
                await SettingsStore.setValue("VideoNotes.recordVideo", null, SettingLevel.DEVICE, false);
            });

            it("switches the record button of the composer in the same timeline", async () => {
                // Both devices can be used already, so nobody is asked
                mockPlatformPeg({ getMediaAccessStatus: vi.fn().mockResolvedValue("granted") });
                wrapAndRender({ room });
                expect(screen.getByRole("button", { name: "Voice message" })).toBeInTheDocument();

                act(() => dis.dispatch({ action: "switch_record_mode", context: TimelineRenderingType.Room }, true));

                expect(await screen.findByRole("button", { name: "Video message" })).toBeInTheDocument();
                expect(screen.getByRole("status")).toHaveTextContent("Switched to video messages");
                expect(SettingsStore.getValue("VideoNotes.recordVideo")).toBe(true);
            });

            it("leaves another timeline's composer alone", () => {
                wrapAndRender({ room });

                act(() => dis.dispatch({ action: "switch_record_mode", context: TimelineRenderingType.Thread }, true));

                expect(screen.getByRole("button", { name: "Voice message" })).toBeInTheDocument();
            });
        });

        it("should not render the send button", () => {
            wrapAndRender({ room });
            expect(screen.queryByLabelText("Send message")).not.toBeInTheDocument();
        });

        describe("when a message has been entered", () => {
            beforeEach(async () => {
                const renderResult = wrapAndRender({ room }).renderResult;
                await addTextToComposerRTL(renderResult, "Hello");
            });

            it("should render the send button", () => {
                expect(screen.getByLabelText("Send message")).toBeInTheDocument();
            });

            it("leaves the record button's mode alone when the room's shortcut is pressed", () => {
                act(() => dis.dispatch({ action: "switch_record_mode", context: TimelineRenderingType.Room }, true));
                expect(SettingsStore.getValue("VideoNotes.recordVideo")).toBe(false);
            });
        });

        describe("with a favorite sticker carrying 😂", () => {
            const favorite = {
                url: "mxc://example.org/joy",
                body: "😂",
                info: { "dev.hloth.telement.emoji": ["😂"] },
            };

            beforeEach(() => {
                vi.spyOn(MatrixClientPeg.safeGet(), "getAccountData").mockImplementation((type) =>
                    type === FAVORITE_STICKERS_EVENT_TYPE
                        ? new MatrixEvent({ type, content: { stickers: [favorite] } })
                        : undefined,
                );
            });

            afterEach(() => {
                vi.mocked(MatrixClientPeg.safeGet().getAccountData).mockRestore();
                vi.mocked(sendSticker).mockClear();
            });

            it("suggests it while the message is 😂 alone, above the reply preview", async () => {
                const reply = mkEvent({
                    event: true,
                    type: "m.room.message",
                    room: room.roomId,
                    user: "@a:server",
                    content: {},
                });
                const { container } = wrapAndRender({ room, replyToEvent: reply }).renderResult;

                addTextToComposer(container, "Hi 😂");
                expect(screen.queryByRole("listbox", { name: "Suggested stickers" })).toBeNull();
                addTextToComposer(container, "😂");
                expect(screen.queryByRole("listbox", { name: "Suggested stickers" })).toBeNull();
                await userEvent.click(screen.getByRole("textbox"));
                await userEvent.keyboard("{Control>}a{/Control}");
                addTextToComposer(container, "😂");

                const suggestions = await screen.findByRole("listbox", { name: "Suggested stickers" });
                expect(suggestions.closest(".mx_TelementStickerSuggestions")!.nextElementSibling).toBe(
                    document.querySelector(".mx_ReplyPreview"),
                );
            });

            it("sends the sticker picked with the arrow keys on Enter, as a reply, and clears the emoji", async () => {
                const reply = mkEvent({
                    event: true,
                    type: "m.room.message",
                    room: room.roomId,
                    user: "@a:server",
                    content: {},
                });
                const { container } = wrapAndRender({ room, replyToEvent: reply }).renderResult;
                addTextToComposer(container, "😂");
                await screen.findByRole("option", { name: "😂" });

                await userEvent.click(screen.getByRole("textbox"));
                await userEvent.keyboard("{ArrowUp}");
                expect(screen.getByRole("option", { name: "😂" })).toHaveAttribute("aria-selected", "true");
                await userEvent.keyboard("{Enter}");

                expect(sendSticker).toHaveBeenCalledWith(room, expect.objectContaining({ url: favorite.url }), {
                    threadId: null,
                    replyTo: reply,
                    context: TimelineRenderingType.Room,
                });
                await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent(""));
                expect(screen.queryByRole("listbox", { name: "Suggested stickers" })).toBeNull();
            });

            it("leaves Enter to the composer while no sticker is picked, and hides the suggestions on Escape", async () => {
                const { container } = wrapAndRender({ room }).renderResult;
                addTextToComposer(container, "😂");
                await screen.findByRole("listbox", { name: "Suggested stickers" });

                await userEvent.click(screen.getByRole("textbox"));
                await userEvent.keyboard("{Escape}");
                expect(screen.queryByRole("listbox", { name: "Suggested stickers" })).toBeNull();
                expect(screen.getByRole("textbox")).toHaveTextContent("😂");

                addTextToComposer(container, "😂");
                await screen.findByRole("listbox", { name: "Suggested stickers" });
                await userEvent.keyboard("{Enter}");
                expect(sendSticker).not.toHaveBeenCalled();
                await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent(""));
            });

            it("suggests nothing while the setting is off", async () => {
                await SettingsStore.setValue("Stickers.suggestByEmoji", null, SettingLevel.DEVICE, false);
                const { container } = wrapAndRender({ room }).renderResult;

                addTextToComposer(container, "😂");

                expect(screen.queryByRole("listbox", { name: "Suggested stickers" })).toBeNull();
                await SettingsStore.setValue("Stickers.suggestByEmoji", null, SettingLevel.DEVICE, null);
            });
        });
    });
});

function wrapAndRender(
    props: Partial<React.ComponentProps<typeof MessageComposer>> = {},
    canSendMessages = true,
    narrow = false,
    tombstone?: MatrixEvent,
) {
    const mockClient = MatrixClientPeg.safeGet();
    const roomId = "myroomid";
    const room: any = props.room || {
        currentState: undefined,
        roomId,
        client: mockClient,
        getMember: function (userId: string): RoomMember {
            return new RoomMember(roomId, userId);
        },
    };

    const roomContext = {
        room,
        canSendMessages,
        tombstone,
        narrow,
        timelineRenderingType: TimelineRenderingType.Room,
    } satisfies Partial<RoomContextType> as RoomContextType;

    const defaultProps = {
        room,
        resizeNotifier: new ResizeNotifier(),
        permalinkCreator: new RoomPermalinkCreator(room),
    };

    const getRawComponent = (props = {}, context = roomContext, client = mockClient) => (
        <SDKContext.Provider value={SDKContextClass.instance}>
            <MatrixClientContext.Provider value={client}>
                <ScopedRoomContextProvider {...context}>
                    <RoomUploadContextProvider>
                        <MessageComposer {...defaultProps} {...props} />
                    </RoomUploadContextProvider>
                </ScopedRoomContextProvider>
            </MatrixClientContext.Provider>
        </SDKContext.Provider>
    );
    return {
        rawComponent: getRawComponent(props, roomContext, mockClient),
        renderResult: render(getRawComponent(props, roomContext, mockClient)),
        roomContext,
    };
}
