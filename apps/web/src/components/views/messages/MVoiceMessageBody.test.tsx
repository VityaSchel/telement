/*
 * Copyright 2025 New Vector Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

// @vitest-environment happy-dom

import { EventType, MatrixEvent, Room } from "matrix-js-sdk/src/matrix";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import React from "react";

import { createTestClient } from "test-utils";
import { MockedPlayback } from "../../../audio/__mocks__";
import { type Playback, PlaybackState } from "../../../audio/Playback";
import { PlaybackManager } from "../../../audio/PlaybackManager";
import type { MediaEventHelper } from "../../../utils/MediaEventHelper";
import MVoiceMessageBody from "./MVoiceMessageBody";
import { PlaybackQueue } from "../../../audio/PlaybackQueue";
import { SDKContextClass } from "../../../contexts/SDKContextClass";
import { TimelineRenderingType } from "../../../contexts/RoomContext";
import { ScopedRoomContextProvider } from "../../../contexts/ScopedRoomContext";
import SettingsStore from "../../../settings/SettingsStore";
import { SettingLevel } from "../../../settings/SettingLevel";

describe("<MVvoiceMessageBody />", () => {
    let event: MatrixEvent;
    beforeEach(() => {
        const playback = new MockedPlayback(PlaybackState.Decoding, 50, 10) as unknown as Playback;
        vi.spyOn(PlaybackManager.instance, "createPlaybackInstance").mockReturnValue(playback);

        const matrixClient = createTestClient();
        const room = new Room("!TESTROOM", matrixClient, "@alice:example.org");
        const playbackQueue = new PlaybackQueue(room, SDKContextClass.instance.roomViewStore);

        vi.spyOn(PlaybackQueue, "forRoom").mockReturnValue(playbackQueue);
        vi.spyOn(playbackQueue, "unsortedEnqueue").mockReturnValue(undefined);

        event = new MatrixEvent({
            room_id: "!room:server",
            sender: "@alice.example.org",
            type: EventType.RoomMessage,
            content: {
                "body": "audio name ",
                "msgtype": "m.audio",
                "url": "mxc://server/audio",
                "org.matrix.msc3946.voice": true,
            },
        });
    });

    it("should render", async () => {
        const mediaEventHelper = {
            sourceBlob: {
                value: {
                    arrayBuffer: () => new ArrayBuffer(8),
                },
            },
        } as unknown as MediaEventHelper;

        await act(() => render(<MVoiceMessageBody mxEvent={event} mediaEventHelper={mediaEventHelper} />));
        expect(await screen.findByTestId("recording-playback")).toBeInTheDocument();
    });

    it.each(Object.values(TimelineRenderingType))(
        "puts no download button under the player in the %s timeline, as the message menu saves it",
        async (timelineRenderingType) => {
            const mediaEventHelper = {
                sourceBlob: { value: { arrayBuffer: () => new ArrayBuffer(8) } },
            } as unknown as MediaEventHelper;

            const { container } = await act(() =>
                render(
                    // Only the rendering type matters here, so the rest of the room's state is left out
                    <ScopedRoomContextProvider {...({ timelineRenderingType } as any)}>
                        <MVoiceMessageBody mxEvent={event} mediaEventHelper={mediaEventHelper} />
                    </ScopedRoomContextProvider>,
                ),
            );

            expect(await screen.findByTestId("recording-playback")).toBeInTheDocument();
            expect(container.querySelector(".mx_MFileBody")).toBeNull();
            expect(screen.queryByText(/^Download/)).not.toBeInTheDocument();
        },
    );

    it("lays out the player while the file downloads rather than a spinner, so the message keeps its size once it loads", async () => {
        const downloading = {
            sourceBlob: { value: new Promise(() => {}) },
        } as unknown as MediaEventHelper;
        event = new MatrixEvent({
            ...event.event,
            content: {
                ...event.getContent(),
                "info": { duration: 3000 },
                "org.matrix.msc1767.audio": { duration: 3000, waveform: [0, 512, 1024] },
            },
        });

        const { container } = await act(() =>
            render(<MVoiceMessageBody mxEvent={event} mediaEventHelper={downloading} />),
        );

        expect(screen.queryByTestId("recording-playback")).not.toBeInTheDocument();
        // The player's own containers, which size it, with the download's ring in place of its play button
        const player = container.querySelector(".mx_MVoiceMessageBody > .mx_VoiceMessagePrimaryContainer")!;
        expect(player).toHaveAttribute("aria-busy", "true");
        expect(player).toContainElement(screen.getByRole("progressbar", { name: "Downloading" }));
        expect(player).toContainElement(screen.getByRole("button", { name: "Cancel download" }));
        expect(player).toContainElement(screen.getByRole("button", { name: "Playback speed: 1×" }));
        expect(screen.queryByRole("button", { name: "Play" })).not.toBeInTheDocument();
        expect(player.querySelectorAll(".mx_RecordingPlayback_timelineLayoutMiddle .mx_Waveform_bar")).toHaveLength(39);
        expect(screen.getByRole("timer")).toHaveTextContent("00:03");
    });

    it("cancels the download from its ring without showing an error, and loads the player once it is started again", async () => {
        let abort!: (error: Error) => void;
        const first = new Promise<Blob>((_resolve, reject) => (abort = reject));
        const values = [first, Promise.resolve({ arrayBuffer: () => new ArrayBuffer(8) })];
        const mediaEventHelper = {
            sourceBlob: {
                get value() {
                    return values.shift();
                },
            },
        } as unknown as MediaEventHelper;
        await act(() => render(<MVoiceMessageBody mxEvent={event} mediaEventHelper={mediaEventHelper} />));

        await userEvent.click(screen.getByRole("button", { name: "Cancel download" }));
        await act(async () => abort(new DOMException("The download was cancelled", "AbortError")));

        expect(screen.queryByText("Error processing voice message")).not.toBeInTheDocument();
        expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: "Download" }));

        expect(await screen.findByTestId("recording-playback")).toBeInTheDocument();
    });

    // Telement
    describe("playback speed", () => {
        const loaded = {
            sourceBlob: { value: { arrayBuffer: () => new ArrayBuffer(8) } },
        } as unknown as MediaEventHelper;

        const voiceEvent = (id: string): MatrixEvent =>
            new MatrixEvent({
                room_id: "!room:server",
                event_id: id,
                sender: "@alice:example.org",
                type: EventType.RoomMessage,
                content: {
                    "body": "Voice message.ogg",
                    "msgtype": "m.audio",
                    "url": "mxc://server/audio",
                    "org.matrix.msc3245.voice": {},
                },
            });

        afterEach(async () => {
            await SettingsStore.setValue("VoiceMessages.playbackSpeed", null, SettingLevel.DEVICE, 1);
        });

        it("plays at the speed this device remembers, shown in a pill after the length", async () => {
            await SettingsStore.setValue("VoiceMessages.playbackSpeed", null, SettingLevel.DEVICE, 2);
            const playback = new MockedPlayback(PlaybackState.Stopped, 5, 0) as unknown as Playback;
            vi.mocked(PlaybackManager.instance.createPlaybackInstance).mockReturnValue(playback);

            await act(() => render(<MVoiceMessageBody mxEvent={event} mediaEventHelper={loaded} />));

            const pill = await screen.findByRole("button", { name: "Playback speed: 2×" });
            expect(screen.getByRole("timer").nextElementSibling).toBe(pill);
            expect(playback.rate).toBe(2);
        });

        it("moves every voice message to the next speed from any pill, 1× to 1.5×, 2×, 3× and back", async () => {
            const playbacks = [0, 1].map(() => new MockedPlayback(PlaybackState.Stopped, 5, 0) as unknown as Playback);
            vi.mocked(PlaybackManager.instance.createPlaybackInstance)
                .mockReturnValueOnce(playbacks[0])
                .mockReturnValueOnce(playbacks[1]);
            await act(() =>
                render(
                    <>
                        <MVoiceMessageBody mxEvent={voiceEvent("$first")} mediaEventHelper={loaded} />
                        <MVoiceMessageBody mxEvent={voiceEvent("$second")} mediaEventHelper={loaded} />
                    </>,
                ),
            );
            await screen.findAllByRole("button", { name: "Playback speed: 1×" });

            for (const speed of ["1.5", "2", "3", "1"]) {
                await userEvent.click(screen.getAllByRole("button", { name: /^Playback speed/ })[1]);
                await waitFor(() =>
                    expect(screen.getAllByRole("button", { name: `Playback speed: ${speed}×` })).toHaveLength(2),
                );
                expect(playbacks.map((playback) => playback.rate)).toEqual([Number(speed), Number(speed)]);
                expect(SettingsStore.getValueAt(SettingLevel.DEVICE, "VoiceMessages.playbackSpeed")).toBe(
                    Number(speed),
                );
            }
        });

        it("keeps the speed for the next voice message the queue plays", async () => {
            const [first, second] = [voiceEvent("$first"), voiceEvent("$second")];
            const room = new Room("!room:server", createTestClient(), "@alice:example.org");
            vi.spyOn(room, "getLiveTimeline").mockReturnValue({
                getEvents: () => [first, second],
            } as unknown as ReturnType<Room["getLiveTimeline"]>);
            const queue = new PlaybackQueue(room, SDKContextClass.instance.roomViewStore);
            vi.mocked(PlaybackQueue.forRoom).mockReturnValue(queue);
            const playbacks = [0, 1].map(() => new MockedPlayback(PlaybackState.Stopped, 5, 0));
            vi.mocked(PlaybackManager.instance.createPlaybackInstance)
                .mockReturnValueOnce(playbacks[0] as unknown as Playback)
                .mockReturnValueOnce(playbacks[1] as unknown as Playback);
            await act(() =>
                render(
                    <>
                        <MVoiceMessageBody mxEvent={first} mediaEventHelper={loaded} />
                        <MVoiceMessageBody mxEvent={second} mediaEventHelper={loaded} />
                    </>,
                ),
            );
            await userEvent.click((await screen.findAllByRole("button", { name: "Playback speed: 1×" }))[0]);
            await userEvent.click((await screen.findAllByRole("button", { name: "Playback speed: 1.5×" }))[0]);

            act(() => {
                playbacks[0].setState(PlaybackState.Playing);
                playbacks[0].setState(PlaybackState.Stopped);
            });

            expect(playbacks[1].play).toHaveBeenCalled();
            expect(playbacks[1].rate).toBe(2);
        });
    });
});
