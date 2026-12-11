/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type IEventRelation, type MatrixClient, type MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import {
    BaseViewModel,
    RecordMode,
    RecordPhase,
    type RecordButtonViewActions,
    type RecordButtonViewSnapshot,
    type RecordingRowViewSnapshot,
    type VideoNoteCameraViewSnapshot,
} from "@element-hq/web-shared-components";

import { _t } from "../../../languageHandler";
import SettingsStore from "../../../settings/SettingsStore";
import { SettingLevel } from "../../../settings/SettingLevel";
import MediaDeviceHandler, { MediaDeviceKindEnum } from "../../../MediaDeviceHandler";
import { PlaybackManager } from "../../../audio/PlaybackManager";
import { RecordingState } from "../../../audio/VoiceRecording";
import { type VoiceMessageRecording } from "../../../audio/VoiceMessageRecording";
import { VoiceRecordingStore } from "../../../stores/VoiceRecordingStore";
import Modal from "../../../Modal";
import ErrorDialog from "../../../components/views/dialogs/ErrorDialog";
import QuestionDialog from "../../../components/views/dialogs/QuestionDialog";
import defaultDispatcher from "../../../dispatcher/dispatcher";
import { type TimelineRenderingType } from "../../../contexts/RoomContext";
import {
    VIDEO_NOTE_MAX_SECONDS,
    VIDEO_NOTE_MIN_SECONDS,
    VideoNoteRecorder,
    VideoNoteRecorderError,
    VideoNoteRecorderEvent,
    type VideoNoteRecording,
} from "../../../telement/video-notes/VideoNoteRecorder";
import { sendVideoNote } from "../../../telement/video-notes/sendVideoNote";
import { showRecorderError } from "../../../telement/video-notes/showRecorderError";
import { askForRecordingAccess, getRecordingAccess } from "../../../telement/video-notes/recordingAccess";
import { type MediaAccessKind } from "../../../BasePlatform";
import { showHoldLongerToast } from "../../../telement/video-notes/holdLongerToast";
import { VideoNoteBodyViewModel } from "../message-body/VideoNoteBodyViewModel";

/** How long the button has to be held to record, as in Telegram; a shorter press is a click. */
export const HOLD_MS = 350;
/** How far the pointer may move before a press stops counting as a hold or a click. */
const HOLD_SLOP_PX = 4;
/** How far left the pointer goes to cancel. */
export const CANCEL_DRAG_PX = 120;
/** How far up the pointer goes to lock. */
export const LOCK_DRAG_PX = 100;
/** How long the hint about holding shows after a click. */
const MODE_HINT_MS = 3000;
const TICK_MS = 33;
/** How often screen readers hear how long the recording is. */
const ANNOUNCE_EVERY_SECONDS = 10;

export interface ComposerRecorderViewModelProps {
    client: MatrixClient;
    room: Room;
    /** The thread the composer writes in. */
    relation?: IEventRelation;
    /** The message the composer replies to. */
    replyToEvent?: MatrixEvent;
    timelineRenderingType: TimelineRenderingType;
    /** Sends the voice recording through the composer's voice message tile, which uploads it. */
    sendVoiceRecording: () => Promise<void>;
}

/** The record button's, the recording row's and the camera's state, which this one view model drives together. */
export type ComposerRecorderViewSnapshot = RecordButtonViewSnapshot &
    RecordingRowViewSnapshot &
    VideoNoteCameraViewSnapshot & {
        /** Whether a recording is under way, which replaces the composer's row. */
        recording: boolean;
    };

/** Minutes, seconds and hundredths, as Telegram's recording row shows them: "0:05,42". */
export function formatRecordingTime(seconds: number): string {
    const hundredths = Math.floor(seconds * 100);
    const minutes = Math.floor(hundredths / 6000);
    const wholeSeconds = Math.floor(hundredths / 100) % 60;
    return `${minutes}:${String(wholeSeconds).padStart(2, "0")},${String(hundredths % 100).padStart(2, "0")}`;
}

function formatAnnouncedTime(seconds: number): string {
    const whole = Math.floor(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** What each mode records with. */
const DEVICES: Record<RecordMode, MediaAccessKind[]> = {
    [RecordMode.VOICE]: ["microphone"],
    [RecordMode.VIDEO]: ["camera", "microphone"],
};

/** How the mode was switched, which decides what the hint after it says. */
type SwitchedBy = "pointer" | "keyboard" | "shortcut";

interface Press {
    x: number;
    y: number;
    /** Set while it may still become a hold. */
    holdTimer: ReturnType<typeof setTimeout> | null;
}

/**
 * Records voice and video messages from the composer's record button, as in Telegram.
 *
 * A click switches between voice and video, which each device remembers, as do the arrow keys on the button and the
 * room's shortcut. Holding the button records until it is let go, which sends the message; dragging left cancels and
 * dragging up locks the recording, so it goes on without holding until the round button sends it, Escape cancels it,
 * or a click elsewhere asks whether to discard it. Enter or Space on the button starts a locked recording. A locked
 * voice recording can be stopped for review in Element's voice message tile. A video message stops at a minute and
 * waits to be sent.
 *
 * The user is asked for the camera and microphone before either is needed: switching to a mode asks for what it records
 * with, and so does recording, which then only starts at the next press, never from behind the system's question.
 */
export class ComposerRecorderViewModel
    extends BaseViewModel<ComposerRecorderViewSnapshot, ComposerRecorderViewModelProps>
    implements RecordButtonViewActions
{
    private press: Press | null = null;
    private videoRecorder: VideoNoteRecorder | null = null;
    private stoppedVideo: Promise<VideoNoteRecording | null> | null = null;
    private posterUrl: string | null = null;
    private voiceRecording: VoiceMessageRecording | null = null;
    private voiceLevel = 0;
    private ticker: ReturnType<typeof setInterval> | null = null;
    private modeHintTimer: ReturnType<typeof setTimeout> | null = null;
    private announcedSeconds = 0;
    private askingToDiscard = false;
    /** While it is being found out whether a mode's devices can be used, the user being asked if need be. */
    private checkingAccess = false;

    public constructor(props: ComposerRecorderViewModelProps) {
        const mode = ComposerRecorderViewModel.storedMode();
        super(props, {
            ...ComposerRecorderViewModel.idleSnapshot(mode),
            mode,
            label: ComposerRecorderViewModel.label(mode),
            modeHint: undefined,
            modeAnnouncement: undefined,
        });
        this.disposables.track(() => this.tearDown());
    }

    private static storedMode(): RecordMode {
        return SettingsStore.getValue("VideoNotes.recordVideo") ? RecordMode.VIDEO : RecordMode.VOICE;
    }

    private static label(mode: RecordMode): string {
        return mode === RecordMode.VIDEO ? _t("telement|composer|record_video") : _t("telement|composer|record_voice");
    }

    /**
     * What explains the mode just switched to: after a click, how to record with the pointer; after an arrow key, or
     * assistive technology, how to record and switch from the keyboard, which screen readers hear too; after the
     * shortcut, which is pressed away from the button, the mode's name, and screen readers hear that it switched.
     */
    private static switchedHint(
        mode: RecordMode,
        by: SwitchedBy,
    ): Pick<ComposerRecorderViewSnapshot, "modeHint" | "modeAnnouncement"> {
        const video = mode === RecordMode.VIDEO;
        switch (by) {
            case "pointer":
                return {
                    modeHint: video
                        ? _t("telement|composer|record_video_hint")
                        : _t("telement|composer|record_voice_hint"),
                    modeAnnouncement: undefined,
                };
            case "keyboard": {
                const hint = video
                    ? _t("telement|composer|record_video_keyboard_hint")
                    : _t("telement|composer|record_voice_keyboard_hint");
                return { modeHint: hint, modeAnnouncement: hint };
            }
            case "shortcut":
                return {
                    modeHint: ComposerRecorderViewModel.label(mode),
                    modeAnnouncement: video
                        ? _t("telement|composer|switched_to_video")
                        : _t("telement|composer|switched_to_voice"),
                };
        }
    }

    private static idleSnapshot(
        mode: RecordMode,
    ): Omit<ComposerRecorderViewSnapshot, "mode" | "label" | "modeHint" | "modeAnnouncement"> {
        return {
            phase: RecordPhase.IDLE,
            recording: false,
            sendLabel:
                mode === RecordMode.VIDEO
                    ? _t("telement|composer|send_video_message")
                    : _t("composer|send_voice_message"),
            stopLabel: undefined,
            level: 0,
            dragX: 0,
            dragY: 0,
            lockProgress: 0,
            recordingTime: formatRecordingTime(0),
            recordingHint: _t("telement|composer|slide_to_cancel"),
            slideToCancel: true,
            recordingRunning: false,
            recordingAnnouncement: "",
            cameraStream: undefined,
            cameraPoster: undefined,
            cameraProgress: 0,
            cameraLabel: _t("telement|composer|camera_preview"),
        };
    }

    private get mode(): RecordMode {
        return this.snapshot.current.mode;
    }

    private get phase(): RecordPhase {
        return this.snapshot.current.phase;
    }

    /** Keeps the composer's thread, reply and room current. */
    public setProps(props: Partial<ComposerRecorderViewModelProps>): void {
        this.props = { ...this.props, ...props };
    }

    public onPressStart = (x: number, y: number): void => {
        if (this.phase !== RecordPhase.IDLE || this.press || this.checkingAccess) return;
        this.hideModeHint();
        this.press = { x, y, holdTimer: setTimeout(this.onHold, HOLD_MS) };
    };

    public onPressMove = (x: number, y: number): void => {
        const press = this.press;
        if (!press) return;
        if (press.holdTimer) {
            if (Math.hypot(x - press.x, y - press.y) > HOLD_SLOP_PX) this.forgetPress();
            return;
        }
        if (this.phase !== RecordPhase.HOLDING) return;

        const dragX = Math.min(x - press.x, 0);
        const dragUp = Math.max(press.y - y, 0);
        if (dragX <= -CANCEL_DRAG_PX) {
            this.cancel();
        } else if (dragUp >= LOCK_DRAG_PX) {
            this.lock();
        } else {
            this.snapshot.merge({ dragX, dragY: 0 - dragUp, lockProgress: dragUp / LOCK_DRAG_PX });
        }
    };

    public onPressEnd = (): void => {
        const press = this.press;
        if (!press) return;
        this.forgetPress();
        if (press.holdTimer) {
            void this.toggleMode("pointer");
        } else if (this.phase === RecordPhase.HOLDING) {
            void this.send();
        }
    };

    public onPressCancel = (): void => {
        const holding = this.press && !this.press.holdTimer;
        this.forgetPress();
        if (holding && this.phase === RecordPhase.HOLDING) this.cancel();
    };

    public onKeyboardStart = (): void => {
        if (this.phase !== RecordPhase.IDLE || this.press || this.checkingAccess) return;
        this.hideModeHint();
        void this.start(true);
    };

    public onToggleMode = (): void => {
        if (this.phase === RecordPhase.IDLE && !this.checkingAccess) void this.toggleMode("keyboard");
    };

    /**
     * The shortcut that switches between voice and video, pressed in the room or the thread (Settings › Keyboard).
     * @returns whether it switched, which it doesn't while the button is pressed or records.
     */
    public onSwitchShortcut = (): boolean => {
        if (this.phase !== RecordPhase.IDLE || this.press || this.checkingAccess) return false;
        void this.toggleMode("shortcut");
        return true;
    };

    public onSend = (): void => {
        if (this.phase === RecordPhase.LOCKED || this.phase === RecordPhase.STOPPED) void this.send();
    };

    public onStop = (): void => {
        if (this.phase !== RecordPhase.LOCKED || !this.voiceRecording) return;
        // Element's voice message tile shows the stopped recording with its waveform, Delete and Send
        this.voiceRecording.off(RecordingState.Ended, this.onVoiceEnded);
        void this.voiceRecording.stop();
        this.reset({ keepVoice: true });
    };

    /**
     * A key pressed anywhere while recording: Escape cancels, Enter sends a locked recording.
     * @returns whether the key was used.
     */
    public onKeyDown = (key: string): boolean => {
        if (this.phase === RecordPhase.IDLE || this.askingToDiscard) return false;
        if (key === "Escape") {
            this.cancel();
            return true;
        }
        if (key === "Enter" && (this.phase === RecordPhase.LOCKED || this.phase === RecordPhase.STOPPED)) {
            void this.send();
            return true;
        }
        return false;
    };

    /**
     * A click outside the round button while a recording is locked: asks whether to discard it.
     * @returns whether the click was used.
     */
    public onClickOutside = (): boolean => {
        if (this.phase !== RecordPhase.LOCKED && this.phase !== RecordPhase.STOPPED) return false;
        if (this.askingToDiscard) return true;
        this.askingToDiscard = true;
        const { finished } = Modal.createDialog(QuestionDialog, {
            title:
                this.mode === RecordMode.VIDEO
                    ? _t("telement|composer|discard_video_message")
                    : _t("telement|composer|discard_voice_message"),
            button: _t("telement|composer|discard"),
            danger: true,
        });
        void finished.then(([discard]: [boolean?]) => {
            this.askingToDiscard = false;
            if (discard) this.cancel();
        });
        return true;
    };

    private onHold = (): void => {
        if (!this.press) return;
        this.press.holdTimer = null;
        void this.start(false);
    };

    private forgetPress(): void {
        if (this.press?.holdTimer) clearTimeout(this.press.holdTimer);
        this.press = null;
    }

    /** Switches to the other mode once its devices can be used, or says why they can't be. */
    private async toggleMode(by: SwitchedBy): Promise<void> {
        const mode = this.mode === RecordMode.VIDEO ? RecordMode.VOICE : RecordMode.VIDEO;
        if ((await this.checkAccess(mode)) === "denied" || this.isDisposed) return;

        void SettingsStore.setValue("VideoNotes.recordVideo", null, SettingLevel.DEVICE, mode === RecordMode.VIDEO);
        this.snapshot.merge({
            ...ComposerRecorderViewModel.idleSnapshot(mode),
            mode,
            label: ComposerRecorderViewModel.label(mode),
        });
        this.showModeHint(by);
    }

    /**
     * Finds out whether the mode's devices can be used, asking the user where the system wants that.
     * @returns whether they can be used: "asked" if the user just allowed it. If not, the user has been told why.
     */
    private async checkAccess(mode: RecordMode): Promise<"granted" | "asked" | "denied"> {
        const kinds = DEVICES[mode];
        this.checkingAccess = true;
        try {
            const access = await getRecordingAccess(kinds);
            if (access === "granted") return "granted";
            // The system's question takes the pointer, so the button wouldn't hear that it was let go
            this.forgetPress();
            if (access === "denied") throw new VideoNoteRecorderError("permission-denied");
            await askForRecordingAccess(kinds);
            return "asked";
        } catch (error) {
            logger.warn("Unable to use the camera or microphone", error);
            const reason = error instanceof VideoNoteRecorderError ? error.reason : "failed";
            if (mode === RecordMode.VIDEO) void showRecorderError(reason);
            else if (reason === "no-device") ComposerRecorderViewModel.showNoMicrophone();
            else ComposerRecorderViewModel.showMicrophoneError();
            return "denied";
        } finally {
            this.checkingAccess = false;
        }
    }

    private static showMicrophoneError(): void {
        Modal.createDialog(ErrorDialog, {
            title: _t("voip|unable_to_access_audio_input_title"),
            description: _t("voip|unable_to_access_audio_input_description"),
        });
    }

    private static showNoMicrophone(): void {
        Modal.createDialog(ErrorDialog, {
            title: _t("voip|no_audio_input_title"),
            description: _t("voip|no_audio_input_description"),
        });
    }

    private showModeHint(by: SwitchedBy): void {
        this.snapshot.merge(ComposerRecorderViewModel.switchedHint(this.mode, by));
        if (this.modeHintTimer) clearTimeout(this.modeHintTimer);
        this.modeHintTimer = setTimeout(() => this.hideModeHint(), MODE_HINT_MS);
    }

    private hideModeHint(): void {
        if (this.modeHintTimer) clearTimeout(this.modeHintTimer);
        this.modeHintTimer = null;
        this.snapshot.merge({ modeHint: undefined, modeAnnouncement: undefined });
    }

    private async start(locked: boolean): Promise<void> {
        const mode = this.mode;
        const access = await this.checkAccess(mode);
        if (this.isDisposed || access === "denied") return;
        if (access === "asked") {
            // Allowed just now: how to record, rather than a recording that starts as the question closes
            this.showModeHint(locked ? "keyboard" : "pointer");
            return;
        }
        if (!locked && !this.press) {
            showHoldLongerToast();
            return;
        }

        this.announcedSeconds = 0;
        this.snapshot.merge({
            ...ComposerRecorderViewModel.idleSnapshot(mode),
            phase: locked ? RecordPhase.LOCKED : RecordPhase.HOLDING,
            recording: true,
            recordingRunning: true,
            ...this.lockedLabels(locked),
            recordingAnnouncement: this.announcement(0),
        });

        PlaybackManager.instance.pauseAllExcept();
        VideoNoteBodyViewModel.pausePlayingWithSound();

        const started = mode === RecordMode.VIDEO ? await this.startVideo() : await this.startVoice();
        if (!started) {
            this.reset();
            return;
        }
        if (this.phase === RecordPhase.IDLE) return;
        this.ticker = setInterval(this.tick, TICK_MS);
    }

    private async startVideo(): Promise<boolean> {
        const devices = await MediaDeviceHandler.getDevices().catch((error) => {
            logger.warn("Unable to list the media devices", error);
            return undefined;
        });
        if (this.isDisposed || this.phase === RecordPhase.IDLE) return false;
        if (
            devices &&
            (!devices[MediaDeviceKindEnum.VideoInput]?.length || !devices[MediaDeviceKindEnum.AudioInput]?.length)
        ) {
            void showRecorderError("no-device");
            return false;
        }

        const recorder = new VideoNoteRecorder();
        this.videoRecorder = recorder;
        this.videoRecorder.on(VideoNoteRecorderEvent.LimitReached, this.onVideoLimit);
        this.videoRecorder.on(VideoNoteRecorderEvent.Failed, this.onVideoFailed);
        const startingPreview = setInterval(() => {
            if (recorder.previewStream) {
                clearInterval(startingPreview);
                if (this.videoRecorder === recorder) this.snapshot.merge({ cameraStream: recorder.previewStream });
            }
        }, TICK_MS);
        let started = true;
        try {
            await recorder.start();
        } catch (error) {
            started = false;
            if (this.videoRecorder === recorder) {
                logger.warn("Unable to record a video message", error);
                void showRecorderError(error instanceof VideoNoteRecorderError ? error.reason : "failed");
            }
        }
        clearInterval(startingPreview);
        if (!started || this.videoRecorder !== recorder) return false;
        this.snapshot.merge({ cameraStream: recorder.previewStream ?? undefined });
        return true;
    }

    private async startVoice(): Promise<boolean> {
        try {
            const devices = await MediaDeviceHandler.getDevices();
            if (!devices?.[MediaDeviceKindEnum.AudioInput]?.length) {
                ComposerRecorderViewModel.showNoMicrophone();
                return false;
            }
        } catch (error) {
            logger.error("Error getting devices: ", error);
            ComposerRecorderViewModel.showMicrophoneError();
            return false;
        }
        if (this.isDisposed || this.phase === RecordPhase.IDLE) return false;

        const id = this.voiceRecordingId;
        try {
            const recording = VoiceRecordingStore.instance.startRecording(id);
            this.voiceRecording = recording;
            this.voiceRecording.on(RecordingState.Ended, this.onVoiceEnded);
            await recording.start();
            if (this.voiceRecording !== recording) return false;
            // Element's recorder only has its live data once it records
            recording.liveData.onUpdate(({ waveform }) => {
                this.voiceLevel = waveform[waveform.length - 1] ?? 0;
            });
            return true;
        } catch (error) {
            logger.error("Error starting recording: ", error);
            ComposerRecorderViewModel.showMicrophoneError();
            this.voiceRecording = null;
            void VoiceRecordingStore.instance.disposeRecording(id);
            return false;
        }
    }

    private get voiceRecordingId(): string {
        return VoiceRecordingStore.getVoiceRecordingId(this.props.room, this.props.relation);
    }

    private lockedLabels(locked: boolean): Partial<ComposerRecorderViewSnapshot> {
        return {
            recordingHint: locked
                ? _t("telement|composer|click_outside_to_cancel")
                : _t("telement|composer|slide_to_cancel"),
            slideToCancel: !locked,
            stopLabel: locked && this.mode === RecordMode.VOICE ? _t("composer|stop_voice_message") : undefined,
        };
    }

    private announcement(seconds: number): string {
        const time = formatAnnouncedTime(seconds);
        return this.mode === RecordMode.VIDEO
            ? _t("telement|composer|recording_video", { time })
            : _t("telement|composer|recording_voice", { time });
    }

    private get elapsedSeconds(): number {
        if (this.videoRecorder) return this.videoRecorder.elapsedSeconds;
        return this.voiceRecording?.durationSeconds ?? 0;
    }

    private tick = (): void => {
        const seconds = this.elapsedSeconds;
        const announced = Math.floor(seconds / ANNOUNCE_EVERY_SECONDS) * ANNOUNCE_EVERY_SECONDS;
        if (announced !== this.announcedSeconds) this.announcedSeconds = announced;
        this.snapshot.merge({
            recordingTime: formatRecordingTime(seconds),
            level: this.videoRecorder ? this.videoRecorder.level : this.voiceLevel,
            cameraProgress: seconds / VIDEO_NOTE_MAX_SECONDS,
            recordingAnnouncement: this.announcement(this.announcedSeconds),
        });
    };

    private lock(): void {
        this.forgetPress();
        this.snapshot.merge({
            phase: RecordPhase.LOCKED,
            dragX: 0,
            dragY: 0,
            lockProgress: 0,
            ...this.lockedLabels(true),
        });
    }

    private onVideoLimit = (): void => {
        const recorder = this.videoRecorder;
        if (!recorder) return;
        this.forgetPress();
        this.stopTicking();
        this.stoppedVideo = recorder.stop();
        this.snapshot.merge({
            phase: RecordPhase.STOPPED,
            dragX: 0,
            dragY: 0,
            lockProgress: 0,
            level: 0,
            recordingRunning: false,
            recordingTime: formatRecordingTime(VIDEO_NOTE_MAX_SECONDS),
            cameraProgress: 1,
            cameraStream: undefined,
            ...this.lockedLabels(true),
            recordingAnnouncement: _t("telement|composer|recording_stopped", {
                time: formatAnnouncedTime(VIDEO_NOTE_MAX_SECONDS),
            }),
        });
        void this.stoppedVideo.then((recording) => {
            if (!recording || this.videoRecorder !== recorder || this.isDisposed) return;
            this.posterUrl = URL.createObjectURL(recording.thumbnail);
            this.snapshot.merge({ cameraPoster: this.posterUrl });
        });
    };

    private onVideoFailed = (): void => {
        this.reset();
        void showRecorderError("failed");
    };

    // Element's recorder stops by itself at its limit; its tile then shows the recording for review
    private onVoiceEnded = (): void => {
        this.voiceRecording?.off(RecordingState.Ended, this.onVoiceEnded);
        if (this.phase !== RecordPhase.IDLE) this.reset({ keepVoice: true });
    };

    private async send(): Promise<void> {
        const { client, room, relation, replyToEvent, timelineRenderingType } = this.props;
        const videoRecorder = this.videoRecorder;
        const stoppedVideo = this.stoppedVideo;
        const voiceRecording = this.voiceRecording;
        const held = this.phase === RecordPhase.HOLDING;
        // The button was let go before the camera or microphone started, or under the shortest length kept
        const tooShort = (): void => {
            if (held) showHoldLongerToast();
        };
        this.reset({ keepVoice: true, keepVideo: true });

        if (videoRecorder) {
            let recording: VideoNoteRecording | null;
            try {
                recording = await (stoppedVideo ?? videoRecorder.stop());
            } catch (error) {
                logger.error("Unable to finish a video message", error);
                return;
            }
            if (!recording) return tooShort();
            sendVideoNote({ client, room, recording, relation, replyToEvent });
        } else if (voiceRecording) {
            voiceRecording.off(RecordingState.Ended, this.onVoiceEnded);
            await voiceRecording.stop();
            if (voiceRecording.durationSeconds < VIDEO_NOTE_MIN_SECONDS) {
                await VoiceRecordingStore.instance.disposeRecording(this.voiceRecordingId);
                return tooShort();
            }
            // The voice message tile replies and clears the reply itself
            await this.props.sendVoiceRecording();
            return;
        } else {
            return tooShort();
        }

        if (replyToEvent) {
            defaultDispatcher.dispatch({ action: "reply_to_event", event: null, context: timelineRenderingType });
        }
        defaultDispatcher.dispatch({ action: "scroll_to_bottom", timelineRenderingType });
    }

    private cancel(): void {
        this.forgetPress();
        this.reset();
    }

    private stopTicking(): void {
        if (this.ticker) clearInterval(this.ticker);
        this.ticker = null;
    }

    /**
     * Ends the recording's interface. Unless kept for sending, a video recording is thrown away and a voice
     * recording disposed.
     */
    private reset({ keepVoice = false, keepVideo = false } = {}): void {
        this.stopTicking();
        this.forgetPress();
        if (this.videoRecorder) {
            this.videoRecorder.off(VideoNoteRecorderEvent.LimitReached, this.onVideoLimit);
            this.videoRecorder.off(VideoNoteRecorderEvent.Failed, this.onVideoFailed);
            if (!keepVideo) this.videoRecorder.cancel();
        }
        this.videoRecorder = null;
        this.stoppedVideo = null;
        if (this.posterUrl) URL.revokeObjectURL(this.posterUrl);
        this.posterUrl = null;
        if (this.voiceRecording) {
            if (!keepVoice && this.phase !== RecordPhase.IDLE) {
                this.voiceRecording.off(RecordingState.Ended, this.onVoiceEnded);
                void VoiceRecordingStore.instance.disposeRecording(this.voiceRecordingId);
            }
        }
        this.voiceRecording = null;
        this.voiceLevel = 0;
        if (this.isDisposed) return;
        this.snapshot.merge(ComposerRecorderViewModel.idleSnapshot(this.mode));
    }

    private tearDown(): void {
        if (this.modeHintTimer) clearTimeout(this.modeHintTimer);
        // A voice recording stays, as Element's tile keeps it for when the user comes back to the room
        void this.voiceRecording?.stop();
        this.voiceRecording?.off(RecordingState.Ended, this.onVoiceEnded);
        this.voiceRecording = null;
        this.reset();
    }
}
