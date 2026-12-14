/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MatrixClient, MatrixEvent, type Room, THREAD_RELATION_TYPE } from "matrix-js-sdk/src/matrix";
import { RecordMode, RecordPhase } from "@element-hq/web-shared-components";
import { stubClient, mkStubRoom } from "test-utils";

import SettingsStore from "../../../settings/SettingsStore";
import { SettingLevel } from "../../../settings/SettingLevel";
import MediaDeviceHandler, { MediaDeviceKindEnum } from "../../../MediaDeviceHandler";
import { PlaybackManager } from "../../../audio/PlaybackManager";
import { VoiceRecordingStore } from "../../../stores/VoiceRecordingStore";
import Modal from "../../../Modal";
import defaultDispatcher from "../../../dispatcher/dispatcher";
import { TimelineRenderingType } from "../../../contexts/RoomContext";
import { RecordingState } from "../../../audio/VoiceRecording";
import { sendVideoNote } from "../../../telement/video-notes/sendVideoNote";
import { showRecorderError } from "../../../telement/video-notes/showRecorderError";
import { showHoldLongerToast } from "../../../telement/video-notes/holdLongerToast";
import { askForRecordingAccess, getRecordingAccess } from "../../../telement/video-notes/recordingAccess";
import {
    VideoNoteRecorderError,
    VideoNoteRecorderEvent,
    type VideoNoteRecording,
} from "../../../telement/video-notes/VideoNoteRecorder";
import {
    CANCEL_DRAG_PX,
    ComposerRecorderViewModel,
    formatRecordingTime,
    HOLD_MS,
    LOCK_DRAG_PX,
} from "./ComposerRecorderViewModel";

const recorders: FakeVideoRecorder[] = [];
let nextStartError: Error | null = null;

class FakeVideoRecorder {
    public listeners = new Map<string, () => void>();
    public previewStream = { id: "preview" } as unknown as MediaStream;
    public elapsedSeconds = 0;
    public level = 0.5;
    public start = vi.fn(async (): Promise<void> => {});
    public cancel = vi.fn();
    public recording: VideoNoteRecording = {
        video: new Blob(["video"], { type: "video/mp4" }),
        thumbnail: new Blob(["thumb"], { type: "image/jpeg" }),
        durationMs: 3000,
    };
    public stop = vi.fn(async (): Promise<VideoNoteRecording | null> => this.recording);
    public constructor() {
        recorders.push(this);
        if (nextStartError) this.start.mockRejectedValue(nextStartError);
        nextStartError = null;
    }
    public on(event: string, listener: () => void): void {
        this.listeners.set(event, listener);
    }
    public off(event: string): void {
        this.listeners.delete(event);
    }
}

vi.mock("../../../telement/video-notes/VideoNoteRecorder", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../../telement/video-notes/VideoNoteRecorder")>()),
    VideoNoteRecorder: vi.fn(function () {
        return new FakeVideoRecorder();
    }),
}));
vi.mock("../../../telement/video-notes/sendVideoNote", () => ({ sendVideoNote: vi.fn() }));
vi.mock("../../../telement/video-notes/showRecorderError", () => ({ showRecorderError: vi.fn() }));
vi.mock("../../../telement/video-notes/holdLongerToast", () => ({ showHoldLongerToast: vi.fn() }));
vi.mock("../../../telement/video-notes/recordingAccess", () => ({
    getRecordingAccess: vi.fn(),
    askForRecordingAccess: vi.fn(),
}));

describe("ComposerRecorderViewModel", () => {
    let client: MatrixClient;
    let room: Room;
    let recordVideo: boolean;
    let scrollOnSend: boolean;
    let sendVoiceRecording: ReturnType<typeof vi.fn<() => Promise<void>>>;
    let vm: ComposerRecorderViewModel;

    function createVm(props: Partial<ConstructorParameters<typeof ComposerRecorderViewModel>[0]> = {}): void {
        vm = new ComposerRecorderViewModel({
            client,
            room,
            timelineRenderingType: TimelineRenderingType.Room,
            sendVoiceRecording,
            ...props,
        });
    }

    /** Lets the view model find out whether it can use the camera and microphone. */
    async function settle(): Promise<void> {
        await vi.advanceTimersByTimeAsync(0);
    }

    async function hold(): Promise<void> {
        vm.onPressStart(100, 100);
        await vi.advanceTimersByTimeAsync(HOLD_MS);
    }

    beforeEach(() => {
        vi.useFakeTimers();
        recorders.length = 0;
        vi.mocked(getRecordingAccess).mockReset().mockResolvedValue("granted");
        vi.mocked(askForRecordingAccess).mockReset().mockResolvedValue(undefined);
        client = stubClient();
        room = mkStubRoom("!room:example.org", "Room", client);
        recordVideo = true;
        scrollOnSend = true;
        vi.spyOn(SettingsStore, "getValue").mockImplementation(((name: string) => {
            if (name === "VideoNotes.recordVideo") return recordVideo;
            if (name === "scrollToBottomOnMessageSent") return scrollOnSend;
            return undefined;
        }) as typeof SettingsStore.getValue);
        vi.spyOn(SettingsStore, "setValue").mockImplementation(async (_name, _room, _level, value) => {
            recordVideo = value as boolean;
        });
        vi.spyOn(MediaDeviceHandler, "getDevices").mockResolvedValue({
            [MediaDeviceKindEnum.AudioInput]: [{ deviceId: "mic" } as MediaDeviceInfo],
            [MediaDeviceKindEnum.VideoInput]: [{ deviceId: "camera" } as MediaDeviceInfo],
            [MediaDeviceKindEnum.AudioOutput]: [],
        });
        vi.spyOn(PlaybackManager.instance, "pauseAllExcept").mockImplementation(() => {});
        vi.spyOn(defaultDispatcher, "dispatch").mockImplementation(() => {});
        sendVoiceRecording = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
        createVm();
    });

    afterEach(() => {
        vm.dispose();
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.mocked(sendVideoNote).mockClear();
        vi.mocked(showRecorderError).mockClear();
        vi.mocked(showHoldLongerToast).mockClear();
    });

    it("formats the length as Telegram does", () => {
        expect(formatRecordingTime(0)).toBe("0:00,00");
        expect(formatRecordingTime(5.427)).toBe("0:05,42");
        expect(formatRecordingTime(60)).toBe("1:00,00");
    });

    it("starts in the mode this device remembers", () => {
        expect(vm.getSnapshot()).toMatchObject({
            mode: RecordMode.VIDEO,
            phase: RecordPhase.IDLE,
            label: "Video message",
            recording: false,
        });
        recordVideo = false;
        createVm();
        expect(vm.getSnapshot()).toMatchObject({ mode: RecordMode.VOICE, label: "Voice message" });
    });

    describe("a click", () => {
        it("switches between video and voice and explains how to record for 3 seconds", async () => {
            vm.onPressStart(100, 100);
            await vi.advanceTimersByTimeAsync(200);
            vm.onPressEnd();
            await settle();

            expect(SettingsStore.setValue).toHaveBeenCalledWith(
                "VideoNotes.recordVideo",
                null,
                SettingLevel.DEVICE,
                false,
            );
            expect(vm.getSnapshot()).toMatchObject({
                mode: RecordMode.VOICE,
                label: "Voice message",
                modeHint: "Hold to record voice. Click to switch to video.",
                sendLabel: "Send voice message",
            });
            await vi.advanceTimersByTimeAsync(3000);
            expect(vm.getSnapshot().modeHint).toBeUndefined();

            vm.onPressStart(100, 100);
            vm.onPressEnd();
            await settle();
            expect(vm.getSnapshot()).toMatchObject({
                mode: RecordMode.VIDEO,
                modeHint: "Hold to record video. Click to switch to voice.",
            });
            expect(recorders).toHaveLength(0);
        });

        it("does nothing once the pointer has moved away", async () => {
            vm.onPressStart(100, 100);
            vm.onPressMove(106, 100);
            await vi.advanceTimersByTimeAsync(400);
            vm.onPressEnd();

            expect(vm.getSnapshot()).toMatchObject({ mode: RecordMode.VIDEO, phase: RecordPhase.IDLE });
            expect(recorders).toHaveLength(0);
        });

        it("says nothing to screen readers, as the tooltip shows the hint", async () => {
            vm.onPressStart(100, 100);
            vm.onPressEnd();
            await settle();
            expect(vm.getSnapshot().modeHint).toBeDefined();
            expect(vm.getSnapshot().modeAnnouncement).toBeUndefined();
        });
    });

    describe("before the user has allowed the camera and microphone", () => {
        beforeEach(() => {
            vi.mocked(getRecordingAccess).mockResolvedValue("ask");
        });

        it("asks for them when switching to video, and switches once they are allowed", async () => {
            recordVideo = false;
            createVm();
            const question = Promise.withResolvers<void>();
            vi.mocked(askForRecordingAccess).mockReturnValue(question.promise);

            vm.onPressStart(100, 100);
            vm.onPressEnd();
            await settle();
            expect(askForRecordingAccess).toHaveBeenCalledExactlyOnceWith(["camera", "microphone"]);
            expect(vm.getSnapshot()).toMatchObject({ mode: RecordMode.VOICE, recording: false });

            question.resolve();
            await settle();
            expect(vm.getSnapshot()).toMatchObject({
                mode: RecordMode.VIDEO,
                modeHint: "Hold to record video. Click to switch to voice.",
            });
        });

        it("stays with voice and says how to allow them when the user doesn't", async () => {
            recordVideo = false;
            createVm();
            vi.mocked(askForRecordingAccess).mockRejectedValue(new VideoNoteRecorderError("permission-denied"));

            vm.onToggleMode();
            await settle();

            expect(showRecorderError).toHaveBeenCalledExactlyOnceWith("permission-denied");
            expect(vm.getSnapshot().mode).toBe(RecordMode.VOICE);
            expect(SettingsStore.setValue).not.toHaveBeenCalled();
        });

        it("asks before recording, which starts only at the next press", async () => {
            const question = Promise.withResolvers<void>();
            vi.mocked(askForRecordingAccess).mockReturnValue(question.promise);

            await hold();
            expect(askForRecordingAccess).toHaveBeenCalledOnce();
            expect(vm.getSnapshot()).toMatchObject({ phase: RecordPhase.IDLE, recording: false });
            // The question is open: the button does nothing
            await hold();
            vm.onKeyboardStart();
            vm.onToggleMode();
            vm.onSwitchShortcut();
            expect(askForRecordingAccess).toHaveBeenCalledOnce();

            vi.mocked(getRecordingAccess).mockResolvedValue("granted");
            question.resolve();
            await vi.advanceTimersByTimeAsync(1000);
            expect(recorders).toHaveLength(0);
            expect(vm.getSnapshot()).toMatchObject({
                recording: false,
                modeHint: "Hold to record video. Click to switch to voice.",
            });

            await hold();
            expect(vm.getSnapshot()).toMatchObject({ phase: RecordPhase.HOLDING, recording: true });
        });

        it("explains how to record from the keyboard once Enter has asked", async () => {
            vm.onKeyboardStart();
            await settle();

            expect(recorders).toHaveLength(0);
            expect(vm.getSnapshot()).toMatchObject({
                phase: RecordPhase.IDLE,
                modeAnnouncement: "Press Enter to record video. Press an arrow key to switch to voice.",
            });
        });

        it("only asks for the microphone to record voice, and says so when it isn't allowed", async () => {
            vi.spyOn(Modal, "createDialog").mockReturnValue({ finished: Promise.resolve([]), close: vi.fn() });
            recordVideo = false;
            createVm();
            vi.mocked(askForRecordingAccess).mockRejectedValue(new VideoNoteRecorderError("permission-denied"));

            await hold();

            expect(askForRecordingAccess).toHaveBeenCalledExactlyOnceWith(["microphone"]);
            expect(Modal.createDialog).toHaveBeenCalledExactlyOnceWith(
                expect.anything(),
                expect.objectContaining({ title: "Unable to access your microphone" }),
            );
            expect(vm.getSnapshot().recording).toBe(false);
        });
    });

    it("doesn't show the recording stage or ask again where the system denies the camera", async () => {
        vi.mocked(getRecordingAccess).mockResolvedValue("denied");
        const phases: RecordPhase[] = [];
        vm.subscribe(() => phases.push(vm.getSnapshot().phase));

        await hold();

        expect(showRecorderError).toHaveBeenCalledExactlyOnceWith("permission-denied");
        expect(askForRecordingAccess).not.toHaveBeenCalled();
        expect(phases).not.toContain(RecordPhase.HOLDING);
        expect(recorders).toHaveLength(0);
    });

    it("says to hold longer when let go while access is being looked up", async () => {
        const lookup = Promise.withResolvers<"granted">();
        vi.mocked(getRecordingAccess).mockReturnValue(lookup.promise);

        await hold();
        vm.onPressEnd();
        lookup.resolve("granted");
        await settle();

        expect(showHoldLongerToast).toHaveBeenCalledOnce();
        expect(recorders).toHaveLength(0);
    });

    describe("the arrow keys on the button, or assistive technology", () => {
        it("switch between video and voice, saying how to record and switch from the keyboard", async () => {
            vm.onToggleMode();
            await settle();

            expect(SettingsStore.setValue).toHaveBeenCalledWith(
                "VideoNotes.recordVideo",
                null,
                SettingLevel.DEVICE,
                false,
            );
            const hint = "Press Enter to record voice. Press an arrow key to switch to video.";
            expect(vm.getSnapshot()).toMatchObject({
                mode: RecordMode.VOICE,
                label: "Voice message",
                modeHint: hint,
                modeAnnouncement: hint,
            });

            vm.onToggleMode();
            await settle();
            expect(vm.getSnapshot()).toMatchObject({
                mode: RecordMode.VIDEO,
                label: "Video message",
                modeAnnouncement: "Press Enter to record video. Press an arrow key to switch to voice.",
            });
            await vi.advanceTimersByTimeAsync(3000);
            expect(vm.getSnapshot()).toMatchObject({ modeHint: undefined, modeAnnouncement: undefined });
        });

        it("take the hint away once a recording starts", async () => {
            vm.onToggleMode();
            await settle();
            vm.onToggleMode();
            await settle();
            expect(vm.getSnapshot().modeHint).toBeDefined();
            vm.onKeyboardStart();
            await vi.advanceTimersByTimeAsync(0);

            expect(vm.getSnapshot()).toMatchObject({
                phase: RecordPhase.LOCKED,
                modeHint: undefined,
                modeAnnouncement: undefined,
            });
        });
    });

    describe("the room's shortcut", () => {
        it("switches between video and voice, naming the mode and telling screen readers", async () => {
            vm.onSwitchShortcut();
            await settle();

            expect(SettingsStore.setValue).toHaveBeenCalledWith(
                "VideoNotes.recordVideo",
                null,
                SettingLevel.DEVICE,
                false,
            );
            expect(vm.getSnapshot()).toMatchObject({
                mode: RecordMode.VOICE,
                modeHint: "Voice message",
                modeAnnouncement: "Switched to voice messages",
            });
            vm.onSwitchShortcut();
            await settle();
            expect(vm.getSnapshot()).toMatchObject({
                mode: RecordMode.VIDEO,
                modeHint: "Video message",
                modeAnnouncement: "Switched to video messages",
            });
        });

        it("does nothing while the button is pressed or records", async () => {
            vm.onPressStart(100, 100);
            vm.onSwitchShortcut();
            await vi.advanceTimersByTimeAsync(HOLD_MS);
            vm.onSwitchShortcut();
            await settle();

            expect(vm.getSnapshot()).toMatchObject({ mode: RecordMode.VIDEO, phase: RecordPhase.HOLDING });
        });
    });

    describe("holding in video mode", () => {
        it("records, showing the camera, the length and the ring, and pauses what plays", async () => {
            await hold();

            expect(recorders).toHaveLength(1);
            expect(recorders[0].start).toHaveBeenCalled();
            expect(PlaybackManager.instance.pauseAllExcept).toHaveBeenCalled();
            expect(vm.getSnapshot()).toMatchObject({
                phase: RecordPhase.HOLDING,
                recording: true,
                recordingRunning: true,
                slideToCancel: true,
                recordingHint: "Slide to cancel",
                cameraStream: recorders[0].previewStream,
                recordingAnnouncement: "Recording a video message, 0:00",
            });

            recorders[0].elapsedSeconds = 15.5;
            await vi.advanceTimersByTimeAsync(40);
            expect(vm.getSnapshot()).toMatchObject({
                recordingTime: "0:15,50",
                cameraProgress: 15.5 / 60,
                level: 0.5,
                recordingAnnouncement: "Recording a video message, 0:10",
            });
        });

        it("sends the note when let go, replying and in the thread", async () => {
            const replyToEvent = new MatrixEvent({ type: "m.room.message", event_id: "$reply" });
            const relation = { rel_type: THREAD_RELATION_TYPE.name, event_id: "$thread" };
            vm.setProps({ replyToEvent, relation });
            await hold();

            vm.onPressEnd();
            await vi.advanceTimersByTimeAsync(0);

            expect(sendVideoNote).toHaveBeenCalledWith({
                client,
                room,
                recording: recorders[0].recording,
                relation,
                replyToEvent,
            });
            expect(defaultDispatcher.dispatch).toHaveBeenCalledWith({
                action: "reply_to_event",
                event: null,
                context: TimelineRenderingType.Room,
            });
            expect(defaultDispatcher.dispatch).toHaveBeenCalledWith({
                action: "scroll_to_bottom",
                timelineRenderingType: TimelineRenderingType.Room,
            });
            expect(vm.getSnapshot()).toMatchObject({ phase: RecordPhase.IDLE, recording: false });
        });

        it("stays where the timeline was after sending the note when the user turned off jumping to the bottom", async () => {
            scrollOnSend = false;
            await hold();

            vm.onPressEnd();
            await vi.advanceTimersByTimeAsync(0);

            expect(sendVideoNote).toHaveBeenCalled();
            expect(defaultDispatcher.dispatch).not.toHaveBeenCalledWith(
                expect.objectContaining({ action: "scroll_to_bottom" }),
            );
        });

        it("sends nothing when the recording was too short to keep, and says to hold longer", async () => {
            await hold();
            recorders[0].stop.mockResolvedValue(null);

            vm.onPressEnd();
            await vi.advanceTimersByTimeAsync(0);

            expect(sendVideoNote).not.toHaveBeenCalled();
            expect(showHoldLongerToast).toHaveBeenCalledTimes(1);
        });

        it("says to hold longer when let go before the camera started", async () => {
            vi.mocked(MediaDeviceHandler.getDevices).mockReturnValue(new Promise(() => {}));
            await hold();
            expect(vm.getSnapshot().phase).toBe(RecordPhase.HOLDING);

            vm.onPressEnd();
            await vi.advanceTimersByTimeAsync(0);

            expect(recorders).toHaveLength(0);
            expect(vm.getSnapshot().phase).toBe(RecordPhase.IDLE);
            expect(showHoldLongerToast).toHaveBeenCalledTimes(1);
        });

        it("follows the pointer left and cancels once dragged far enough", async () => {
            await hold();

            vm.onPressMove(100 - CANCEL_DRAG_PX / 2, 100);
            expect(vm.getSnapshot().dragX).toBe(-CANCEL_DRAG_PX / 2);
            vm.onPressMove(100 - CANCEL_DRAG_PX - 1, 100);
            vm.onPressEnd();
            await vi.advanceTimersByTimeAsync(0);

            expect(recorders[0].cancel).toHaveBeenCalled();
            expect(sendVideoNote).not.toHaveBeenCalled();
            expect(vm.getSnapshot().phase).toBe(RecordPhase.IDLE);
        });

        it("locks when dragged far enough up, and the round button sends it then", async () => {
            await hold();

            vm.onPressMove(100, 100 - LOCK_DRAG_PX / 2);
            expect(vm.getSnapshot()).toMatchObject({ dragY: -LOCK_DRAG_PX / 2, lockProgress: 0.5 });
            vm.onPressMove(100, 100 - LOCK_DRAG_PX);
            expect(vm.getSnapshot()).toMatchObject({
                phase: RecordPhase.LOCKED,
                dragY: 0,
                slideToCancel: false,
                recordingHint: "Click outside of circle to cancel",
                stopLabel: undefined,
            });
            vm.onPressEnd();
            await vi.advanceTimersByTimeAsync(0);
            expect(sendVideoNote).not.toHaveBeenCalled();

            vm.onSend();
            await vi.advanceTimersByTimeAsync(0);
            expect(sendVideoNote).toHaveBeenCalledTimes(1);
        });

        it("cancels when the browser takes the pointer", async () => {
            await hold();
            vm.onPressCancel();
            expect(recorders[0].cancel).toHaveBeenCalled();
        });

        it("stops at a minute and waits to be sent, showing the first frame", async () => {
            vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:poster");
            vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
            await hold();

            recorders[0].listeners.get(VideoNoteRecorderEvent.LimitReached)!();
            await vi.advanceTimersByTimeAsync(0);
            expect(vm.getSnapshot()).toMatchObject({
                phase: RecordPhase.STOPPED,
                recordingTime: "1:00,00",
                recordingRunning: false,
                cameraProgress: 1,
                cameraStream: undefined,
                cameraPoster: "blob:poster",
                recordingAnnouncement: "Recording stopped at 1:00",
            });

            vm.onPressEnd();
            await vi.advanceTimersByTimeAsync(0);
            expect(sendVideoNote).not.toHaveBeenCalled();

            expect(vm.onKeyDown("Enter")).toBe(true);
            await vi.advanceTimersByTimeAsync(0);
            expect(sendVideoNote).toHaveBeenCalledTimes(1);
            expect(recorders[0].stop).toHaveBeenCalledTimes(1);
            expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:poster");
        });

        it("explains why it can't record", async () => {
            nextStartError = new VideoNoteRecorderError("permission-denied");
            await hold();

            expect(showRecorderError).toHaveBeenCalledWith("permission-denied");
            expect(vm.getSnapshot()).toMatchObject({ phase: RecordPhase.IDLE, recording: false });
        });

        it("asks for a camera when there is none", async () => {
            vi.mocked(MediaDeviceHandler.getDevices).mockResolvedValue({
                [MediaDeviceKindEnum.AudioInput]: [{ deviceId: "mic" } as MediaDeviceInfo],
                [MediaDeviceKindEnum.VideoInput]: [],
                [MediaDeviceKindEnum.AudioOutput]: [],
            });
            await hold();

            expect(showRecorderError).toHaveBeenCalledWith("no-device");
            expect(recorders).toHaveLength(0);
            expect(vm.getSnapshot().phase).toBe(RecordPhase.IDLE);
        });

        it("stops when the camera fails", async () => {
            await hold();
            recorders[0].listeners.get(VideoNoteRecorderEvent.Failed)!();

            expect(showRecorderError).toHaveBeenCalledWith("failed");
            expect(vm.getSnapshot().phase).toBe(RecordPhase.IDLE);
        });

        it("throws the recording away when the composer goes", async () => {
            await hold();
            vm.dispose();
            expect(recorders[0].cancel).toHaveBeenCalled();
            createVm();
        });
    });

    describe("from the keyboard", () => {
        it("starts a locked recording; Enter sends it", async () => {
            vm.onKeyboardStart();
            await vi.advanceTimersByTimeAsync(0);
            expect(vm.getSnapshot().phase).toBe(RecordPhase.LOCKED);

            expect(vm.onKeyDown("a")).toBe(false);
            expect(vm.onKeyDown("Enter")).toBe(true);
            await vi.advanceTimersByTimeAsync(0);
            expect(sendVideoNote).toHaveBeenCalledTimes(1);
        });

        it("Escape cancels", async () => {
            vm.onKeyboardStart();
            await vi.advanceTimersByTimeAsync(0);

            expect(vm.onKeyDown("Escape")).toBe(true);
            expect(recorders[0].cancel).toHaveBeenCalled();
            expect(vm.onKeyDown("Escape")).toBe(false);
        });

        it("sends nothing from a locked recording too short to keep, without saying to hold", async () => {
            vm.onKeyboardStart();
            await vi.advanceTimersByTimeAsync(0);
            recorders[0].stop.mockResolvedValue(null);

            vm.onKeyDown("Enter");
            await vi.advanceTimersByTimeAsync(0);

            expect(sendVideoNote).not.toHaveBeenCalled();
            expect(showHoldLongerToast).not.toHaveBeenCalled();
        });
    });

    describe("a click elsewhere while locked", () => {
        it("asks whether to discard the recording", async () => {
            let answer!: (value: [boolean]) => void;
            const createDialog = vi.spyOn(Modal, "createDialog").mockReturnValue({
                finished: new Promise((resolve) => (answer = resolve)),
                close: vi.fn(),
            } as never);
            vm.onKeyboardStart();
            await vi.advanceTimersByTimeAsync(0);

            expect(vm.onClickOutside()).toBe(true);
            expect(createDialog).toHaveBeenCalledWith(
                expect.anything(),
                expect.objectContaining({ title: "Discard this video message?", button: "Discard", danger: true }),
            );
            expect(vm.onKeyDown("Escape")).toBe(false);
            answer([true]);
            await vi.advanceTimersByTimeAsync(0);
            expect(recorders[0].cancel).toHaveBeenCalled();
        });

        it("keeps recording when the user doesn't discard it", async () => {
            vi.spyOn(Modal, "createDialog").mockReturnValue({
                finished: Promise.resolve([false]),
                close: vi.fn(),
            } as never);
            vm.onKeyboardStart();
            await vi.advanceTimersByTimeAsync(0);

            vm.onClickOutside();
            await vi.advanceTimersByTimeAsync(0);
            expect(recorders[0].cancel).not.toHaveBeenCalled();
            expect(vm.getSnapshot().phase).toBe(RecordPhase.LOCKED);
        });

        it("is left alone while nothing is locked", () => {
            expect(vm.onClickOutside()).toBe(false);
        });
    });

    describe("in voice mode", () => {
        let voice: {
            start: ReturnType<typeof vi.fn>;
            stop: ReturnType<typeof vi.fn>;
            on: ReturnType<typeof vi.fn>;
            off: ReturnType<typeof vi.fn>;
            durationSeconds: number;
            readonly liveData: { onUpdate: ReturnType<typeof vi.fn> };
        };

        beforeEach(() => {
            recordVideo = false;
            vm.dispose();
            createVm();
            let started = false;
            const liveData = { onUpdate: vi.fn() };
            voice = {
                start: vi.fn(async () => {
                    started = true;
                }),
                stop: vi.fn().mockResolvedValue(new Uint8Array()),
                on: vi.fn(),
                off: vi.fn(),
                durationSeconds: 4,
                // Element's recorder throws for its live data before it records
                get liveData() {
                    if (!started) throw new Error("No observable when not recording");
                    return liveData;
                },
            };
            vi.spyOn(VoiceRecordingStore.instance, "startRecording").mockReturnValue(voice as never);
            vi.spyOn(VoiceRecordingStore.instance, "disposeRecording").mockResolvedValue(undefined);
        });

        it("records with the same row and sends through the voice message tile when let go", async () => {
            await hold();

            expect(VoiceRecordingStore.instance.startRecording).toHaveBeenCalledWith("!room:example.org");
            expect(vm.getSnapshot()).toMatchObject({
                phase: RecordPhase.HOLDING,
                cameraStream: undefined,
                recordingAnnouncement: "Recording a voice message, 0:00",
            });
            vm.onPressEnd();
            await vi.advanceTimersByTimeAsync(0);

            expect(voice.stop).toHaveBeenCalled();
            expect(sendVoiceRecording).toHaveBeenCalled();
            expect(VoiceRecordingStore.instance.disposeRecording).not.toHaveBeenCalled();
        });

        it("pulses with the microphone's level once Element's recorder records", async () => {
            await hold();
            const onUpdate = voice.liveData.onUpdate.mock.calls[0][0];

            onUpdate({ waveform: [0.2, 0.7], timeSeconds: 1 });
            await vi.advanceTimersByTimeAsync(40);

            expect(vm.getSnapshot().level).toBe(0.7);
        });

        it("throws away a recording under half a second, and says to hold longer", async () => {
            voice.durationSeconds = 0.3;
            await hold();
            vm.onPressEnd();
            await vi.advanceTimersByTimeAsync(0);

            expect(sendVoiceRecording).not.toHaveBeenCalled();
            expect(VoiceRecordingStore.instance.disposeRecording).toHaveBeenCalledWith("!room:example.org");
            expect(showHoldLongerToast).toHaveBeenCalledTimes(1);
        });

        it("says so when there is no microphone", async () => {
            vi.spyOn(Modal, "createDialog").mockReturnValue({ finished: Promise.resolve([]), close: vi.fn() });
            vi.mocked(MediaDeviceHandler.getDevices).mockResolvedValue({
                [MediaDeviceKindEnum.AudioInput]: [],
                [MediaDeviceKindEnum.VideoInput]: [],
                [MediaDeviceKindEnum.AudioOutput]: [],
            });
            await hold();

            expect(Modal.createDialog).toHaveBeenCalledExactlyOnceWith(
                expect.anything(),
                expect.objectContaining({ title: "No microphone found" }),
            );
            expect(VoiceRecordingStore.instance.startRecording).not.toHaveBeenCalled();
            expect(vm.getSnapshot().phase).toBe(RecordPhase.IDLE);
        });

        it("says so when the microphones can't be listed", async () => {
            vi.spyOn(Modal, "createDialog").mockReturnValue({ finished: Promise.resolve([]), close: vi.fn() });
            vi.mocked(MediaDeviceHandler.getDevices).mockRejectedValue(new Error("No devices"));
            await hold();

            expect(Modal.createDialog).toHaveBeenCalledExactlyOnceWith(
                expect.anything(),
                expect.objectContaining({ title: "Unable to access your microphone" }),
            );
            expect(VoiceRecordingStore.instance.startRecording).not.toHaveBeenCalled();
            expect(vm.getSnapshot().phase).toBe(RecordPhase.IDLE);
        });

        it("says to hold longer when let go before the microphone started", async () => {
            vi.mocked(MediaDeviceHandler.getDevices).mockReturnValue(new Promise(() => {}));
            await hold();

            vm.onPressEnd();
            await vi.advanceTimersByTimeAsync(0);

            expect(VoiceRecordingStore.instance.startRecording).not.toHaveBeenCalled();
            expect(sendVoiceRecording).not.toHaveBeenCalled();
            expect(showHoldLongerToast).toHaveBeenCalledTimes(1);
        });

        it("stops a locked recording for review in Element's tile", async () => {
            vm.onKeyboardStart();
            await vi.advanceTimersByTimeAsync(0);
            expect(vm.getSnapshot()).toMatchObject({ phase: RecordPhase.LOCKED, stopLabel: "Stop recording" });

            vm.onStop();
            await vi.advanceTimersByTimeAsync(0);

            expect(voice.stop).toHaveBeenCalled();
            expect(VoiceRecordingStore.instance.disposeRecording).not.toHaveBeenCalled();
            expect(sendVoiceRecording).not.toHaveBeenCalled();
            expect(vm.getSnapshot().phase).toBe(RecordPhase.IDLE);
        });

        it("hands over to the tile when Element's recorder stops at its limit", async () => {
            await hold();
            const onEnded = voice.on.mock.calls.find(([event]) => event === RecordingState.Ended)![1];

            onEnded();

            expect(vm.getSnapshot().phase).toBe(RecordPhase.IDLE);
            expect(VoiceRecordingStore.instance.disposeRecording).not.toHaveBeenCalled();
        });

        it("disposes a cancelled recording", async () => {
            await hold();
            vm.onPressMove(100 - CANCEL_DRAG_PX, 100);

            expect(VoiceRecordingStore.instance.disposeRecording).toHaveBeenCalledWith("!room:example.org");
        });

        it("keeps a recording when the composer goes, for when the user comes back", async () => {
            await hold();
            vm.dispose();

            expect(voice.stop).toHaveBeenCalled();
            expect(VoiceRecordingStore.instance.disposeRecording).not.toHaveBeenCalled();
            createVm();
        });
    });
});
