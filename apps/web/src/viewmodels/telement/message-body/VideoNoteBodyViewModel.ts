/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { logger } from "matrix-js-sdk/src/logger";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { type MediaEventContent, type VideoInfo } from "matrix-js-sdk/src/types";
import {
    BaseViewModel,
    formatSeconds,
    VideoNoteBodyViewState,
    VideoNoteCorner,
    VideoNotePlaybackState,
    type VideoNoteBodyViewModel as VideoNoteBodyViewModelInterface,
    type VideoNoteBodyViewSnapshot,
} from "@element-hq/web-shared-components";

import { _t } from "../../../languageHandler";
import SettingsStore from "../../../settings/SettingsStore";
import { mediaFromContent } from "../../../customisations/Media";
import { PlaybackManager } from "../../../audio/PlaybackManager";
import { type MediaEventHelper } from "../../../utils/MediaEventHelper";
import {
    getVideoNoteUpload,
    type VideoNoteUpload,
    VideoNoteUploadEvent,
} from "../../../telement/video-notes/VideoNoteUpload";
import {
    isPlayingVideoNote,
    pauseVideoNotes,
    registerVideoNote,
    setPlayingVideoNote,
    type VideoNotePlayer,
} from "../../../telement/video-notes/videoNotePlayback";
import { MessagePlayer } from "../../../telement/player/MessagePlayer";
import { type PlayableVideoNote } from "../../../telement/player/VideoNoteTrack";
import { getPlaybackSpeed, watchPlaybackSpeed } from "../../../telement/media/playbackSpeed";

/** Telegram's note in the chat, whatever the size of pictures. */
export const VIDEO_NOTE_DIAMETER = 280;
/** A note grows to this while it plays with sound, as in Telegram for iOS. */
export const VIDEO_NOTE_PLAYING_DIAMETER = 360;

/** The corner the last note floated in, which the next one floats in too. */
let floatingCorner: VideoNoteCorner = VideoNoteCorner.TOP_RIGHT;

export interface VideoNoteBodyViewModelProps {
    /**
     * Video note event being rendered.
     */
    mxEvent: MatrixEvent;
    /**
     * Helper for resolving encrypted and unencrypted media sources.
     */
    mediaEventHelper?: MediaEventHelper;
    /**
     * Telement: whether the view model destroys the helper as it goes, as one the player makes for a message no tile
     * shows does.
     */
    ownsMediaEventHelper?: boolean;
    /**
     * Whether the note is being rendered for export instead of live playback.
     */
    forExport?: boolean;
    /**
     * Whether playback and silent looping should be disabled.
     */
    inhibitInteraction?: boolean;
    /**
     * The largest the circle may be, playing or not, where pictures are capped too, such as the pinned messages card.
     */
    maxDiameter?: number;
    /**
     * Whether the media should currently be shown instead of the preview button.
     */
    mediaVisible: boolean;
    /**
     * Callback invoked when the hidden-media preview is revealed.
     */
    onPreviewClick?: () => void;
}

interface InternalState {
    /**
     * Decrypted playable media URL for encrypted notes.
     */
    decryptedUrl: string | null;
    /**
     * Decrypted thumbnail URL for encrypted notes.
     */
    decryptedThumbnailUrl: string | null;
    /**
     * Last media-processing error, if any.
     */
    error: unknown | null;
    /**
     * Whether the source is being decrypted because the user asked to play it.
     */
    fetchingSource: boolean;
    playbackState: VideoNotePlaybackState;
    currentTimeSeconds: number;
    /**
     * Duration reported by the media element, used when the event has no duration.
     */
    loadedDurationSeconds: number | null;
    /**
     * Whether video messages may loop silently ("Autoplay video messages", off with reduced motion).
     */
    autoplay: boolean;
    /** Whether the note is in the part of the timeline that shows. */
    inTimeline: boolean;
    /** Whether the window shows. */
    windowVisible: boolean;
    /** Whether the pointer or the focus is on the note. */
    hovered: boolean;
    /** How fast voice and video messages play with sound on this device. */
    playbackSpeed: number;
    /** Where the player last moved the note to, with a new key for each move. */
    seek: { seconds: number; key: number } | null;
}

/**
 * View model for a round video note (MSC4546) in the timeline.
 *
 * The note loops silently while it is on screen, when video messages may autoplay, or while it is hovered otherwise.
 * Clicking it plays it with sound from the start, growing it, at the speed voice messages play at, which the player's
 * speed menu sets, and only one note plays with sound at a time, pausing any other media; at its end, the
 * next voice or video message plays. Scrolled away while it plays, it floats in a corner of the chat. A note this
 * device is sending plays from memory, with its upload's progress.
 */
export class VideoNoteBodyViewModel
    extends BaseViewModel<VideoNoteBodyViewSnapshot, VideoNoteBodyViewModelProps>
    implements VideoNoteBodyViewModelInterface, VideoNotePlayer, PlayableVideoNote
{
    private state: InternalState;
    private upload: VideoNoteUpload | null = null;
    private releaseUpload: (() => void) | null = null;
    private unregister: () => void;

    public constructor(props: VideoNoteBodyViewModelProps) {
        const initialState: InternalState = {
            decryptedUrl: null,
            decryptedThumbnailUrl: null,
            error: null,
            fetchingSource: false,
            playbackState: VideoNotePlaybackState.PREVIEW,
            currentTimeSeconds: 0,
            loadedDurationSeconds: null,
            autoplay: SettingsStore.getValue("autoplayVideo"),
            inTimeline: false,
            windowVisible: true,
            hovered: false,
            playbackSpeed: getPlaybackSpeed(),
            seek: null,
        };
        const upload = getVideoNoteUpload(props.mxEvent) ?? null;
        super(props, VideoNoteBodyViewModel.computeSnapshot(props, initialState, upload));
        this.state = initialState;
        this.watchUpload(upload);
        this.unregister = registerVideoNote(props.mxEvent, this);

        const autoplayWatcherRef = SettingsStore.watchSetting("autoplayVideo", null, (_s, _r, _l, _nvl, value) => {
            this.updateState({ autoplay: !!value });
        });
        this.disposables.track(() => SettingsStore.unwatchSetting(autoplayWatcherRef));
        this.disposables.track(watchPlaybackSpeed((playbackSpeed) => this.updateState({ playbackSpeed })));
        this.disposables.track(() => {
            this.unregister();
            this.watchUpload(null);
            if (isPlayingVideoNote(this)) setPlayingVideoNote(null);
            if (this.props.ownsMediaEventHelper) this.props.mediaEventHelper?.destroy();
        });
    }

    /** The note's event. */
    public get event(): MatrixEvent {
        return this.props.mxEvent;
    }

    /** Whether it plays with sound now. */
    public get playing(): boolean {
        return this.state.playbackState === VideoNotePlaybackState.PLAYING;
    }

    /** How far it has played with sound. */
    public get currentTimeSeconds(): number {
        return this.state.currentTimeSeconds;
    }

    /** How long it lasts, 0 until known. */
    public get durationSeconds(): number {
        return VideoNoteBodyViewModel.getDurationSeconds(this.props, this.state) ?? 0;
    }

    /**
     * Pauses the note that is playing with sound, so that other media, such as the video viewer, plays alone.
     */
    public static pausePlayingWithSound(): void {
        pauseVideoNotes();
    }

    private static canPlay(props: VideoNoteBodyViewModelProps): boolean {
        return !props.inhibitInteraction && !props.forExport;
    }

    private static loopsPreview(props: VideoNoteBodyViewModelProps, state: InternalState): boolean {
        if (!VideoNoteBodyViewModel.canPlay(props) || !state.windowVisible) return false;
        return state.autoplay ? state.inTimeline : state.hovered;
    }

    private static getDurationSeconds(props: VideoNoteBodyViewModelProps, state: InternalState): number | null {
        const durationMs = props.mxEvent.getContent<MediaEventContent & { info?: VideoInfo }>().info?.duration;
        if (typeof durationMs === "number" && durationMs > 0) {
            return durationMs / 1000;
        }
        return state.loadedDurationSeconds;
    }

    private static computeSnapshot(
        props: VideoNoteBodyViewModelProps,
        state: InternalState,
        upload: VideoNoteUpload | null,
    ): VideoNoteBodyViewSnapshot {
        const playing = state.playbackState !== VideoNotePlaybackState.PREVIEW;
        const diameter = Math.min(
            playing ? VIDEO_NOTE_PLAYING_DIAMETER : VIDEO_NOTE_DIAMETER,
            props.maxDiameter ?? Infinity,
        );
        const content = props.mxEvent.getContent<MediaEventContent>();
        // A note left unsent from an earlier session, whose upload never finished, has no file
        const hasMedia = !!upload || !!content.url || !!content.file;

        if (state.error !== null || !hasMedia) {
            return {
                state: VideoNoteBodyViewState.ERROR,
                diameter,
                errorLabel: _t("timeline|m.video|error_decrypting"),
            };
        }

        if (!props.mediaVisible && !upload) {
            return {
                state: VideoNoteBodyViewState.HIDDEN,
                diameter,
                hiddenButtonLabel: _t("timeline|m.video|show_video"),
            };
        }

        const loopPreview = VideoNoteBodyViewModel.loopsPreview(props, state);
        let src: string | undefined;
        let poster: string | undefined;
        if (upload) {
            src = upload.videoUrl;
            poster = upload.thumbnailUrl;
        } else if (props.forExport) {
            src = content.file?.url ?? content.url;
        } else {
            const media = mediaFromContent(content);
            if (media.isEncrypted) {
                if (state.decryptedUrl === null && state.fetchingSource) {
                    return { state: VideoNoteBodyViewState.LOADING, diameter };
                }
                src = state.decryptedUrl ?? undefined;
                poster = state.decryptedThumbnailUrl ?? undefined;
            } else {
                src = media.srcHttp ?? undefined;
                poster = (media.hasThumbnail && media.thumbnailHttp) || undefined;
            }
        }

        const durationSeconds = VideoNoteBodyViewModel.getDurationSeconds(props, state);
        const shownSeconds = playing ? state.currentTimeSeconds : durationSeconds;

        return {
            state: VideoNoteBodyViewState.READY,
            diameter,
            src,
            poster,
            loopPreview,
            playbackState: state.playbackState,
            progress: durationSeconds ? Math.min(state.currentTimeSeconds / durationSeconds, 1) : 0,
            durationLabel: shownSeconds === null ? undefined : formatSeconds(shownSeconds, { minutesMinLength: 1 }),
            playbackSpeed: playing ? state.playbackSpeed : undefined,
            toggleLabel:
                state.playbackState === VideoNotePlaybackState.PLAYING
                    ? _t("telement|video_note|pause")
                    : _t("telement|video_note|play"),
            upload:
                upload?.state === "uploading"
                    ? { progress: upload.progress, cancelLabel: _t("telement|video_note|cancel_upload") }
                    : undefined,
            floating:
                playing && !state.inTimeline
                    ? { corner: floatingCorner, stopLabel: _t("telement|video_note|stop") }
                    : undefined,
            seek: playing ? (state.seek ?? undefined) : undefined,
        };
    }

    private refresh(): void {
        this.snapshot.set(VideoNoteBodyViewModel.computeSnapshot(this.props, this.state, this.upload));
    }

    private updateState(changes: Partial<InternalState>): void {
        const loopedBefore = VideoNoteBodyViewModel.loopsPreview(this.props, this.state);
        this.state = { ...this.state, ...changes };
        this.refresh();
        // An encrypted note decrypts its video once it first has to loop
        if (!loopedBefore && VideoNoteBodyViewModel.loopsPreview(this.props, this.state)) void this.decryptMedia();
    }

    private updateProps(changes: Partial<VideoNoteBodyViewModelProps>): void {
        this.props = { ...this.props, ...changes };
        this.refresh();
    }

    private watchUpload(upload: VideoNoteUpload | null): void {
        if (this.upload === upload) return;
        this.upload?.off(VideoNoteUploadEvent.Update, this.onUploadUpdate);
        this.releaseUpload?.();
        this.upload = upload;
        this.releaseUpload = upload?.use() ?? null;
        upload?.on(VideoNoteUploadEvent.Update, this.onUploadUpdate);
    }

    private onUploadUpdate = (): void => {
        if (this.upload?.state === "cancelled") this.stopPlaying();
        this.refresh();
    };

    private isCurrent(event: MatrixEvent, helper: MediaEventHelper | undefined): boolean {
        return !this.isDisposed && event === this.props.mxEvent && helper === this.props.mediaEventHelper;
    }

    private isEncrypted(): boolean {
        return !this.upload && !this.props.forExport && !!this.props.mediaEventHelper?.media.isEncrypted;
    }

    /**
     * Decrypts the thumbnail, and the video itself once the note loops in the timeline.
     */
    private async decryptMedia(): Promise<void> {
        const event = this.props.mxEvent;
        const helper = this.props.mediaEventHelper;
        if (!helper || !this.isEncrypted()) return;
        const needsVideo =
            this.state.decryptedUrl === null && VideoNoteBodyViewModel.loopsPreview(this.props, this.state);
        if (this.state.decryptedThumbnailUrl !== null && !needsVideo) return;

        try {
            const decryptedThumbnailUrl = await helper.thumbnailUrl.value;
            const decryptedUrl = needsVideo ? await helper.sourceUrl.value : this.state.decryptedUrl;
            if (!this.isCurrent(event, helper)) return;
            this.state = { ...this.state, decryptedThumbnailUrl, decryptedUrl };
            this.refresh();
        } catch (error) {
            if (!this.isCurrent(event, helper)) return;
            logger.warn("Unable to decrypt video note: ", error);
            this.updateState({ error });
        }
    }

    private async decryptSourceForPlayback(): Promise<boolean> {
        const event = this.props.mxEvent;
        const helper = this.props.mediaEventHelper;
        if (!helper) return false;

        this.updateState({ fetchingSource: true });
        try {
            const decryptedUrl = await helper.sourceUrl.value;
            if (!this.isCurrent(event, helper)) return false;
            this.updateState({ decryptedUrl, fetchingSource: false });
            return true;
        } catch (error) {
            if (!this.isCurrent(event, helper)) return false;
            logger.warn("Unable to decrypt video note: ", error);
            this.updateState({ error, fetchingSource: false });
            return false;
        }
    }

    private startPlaying(fromStart: boolean): void {
        // Pauses everything else, the note playing with sound included, before this one claims the sound
        PlaybackManager.instance.pauseAllExcept();
        setPlayingVideoNote(this);
        this.updateState({
            playbackState: VideoNotePlaybackState.PLAYING,
            currentTimeSeconds: fromStart ? 0 : this.state.currentTimeSeconds,
            seek: fromStart ? null : this.state.seek,
        });
        // The player holds it while it plays, so that it plays on in other chats
        MessagePlayer.instance.followVideoNote(this);
    }

    private stopPlaying(): void {
        if (isPlayingVideoNote(this)) setPlayingVideoNote(null);
        this.updateState({ playbackState: VideoNotePlaybackState.PREVIEW, currentTimeSeconds: 0, seek: null });
        MessagePlayer.instance.forgetVideoNote(this);
    }

    private async playFromPreview(): Promise<void> {
        if (!VideoNoteBodyViewModel.canPlay(this.props) || this.state.fetchingSource) return;
        if (this.isEncrypted() && this.state.decryptedUrl === null) {
            if (!(await this.decryptSourceForPlayback())) return;
        }
        this.startPlaying(true);
    }

    public loadInitialMediaIfVisible(): void {
        if (this.props.mediaVisible) void this.decryptMedia();
    }

    public setEvent(mxEvent: MatrixEvent, mediaEventHelper?: MediaEventHelper): void {
        if (this.props.mxEvent === mxEvent && this.props.mediaEventHelper === mediaEventHelper) return;
        // Telement: a tile showing the note the player plays again brings a helper of its own for the same message,
        // which mustn't stop it
        if (this.props.mxEvent === mxEvent && this.state.playbackState !== VideoNotePlaybackState.PREVIEW) return;
        const eventChanged = this.props.mxEvent !== mxEvent;
        this.props = { ...this.props, mxEvent, mediaEventHelper };
        if (eventChanged) {
            this.unregister();
            this.unregister = registerVideoNote(mxEvent, this);
            this.watchUpload(getVideoNoteUpload(mxEvent) ?? null);
        }
        if (isPlayingVideoNote(this)) setPlayingVideoNote(null);
        this.updateState({
            decryptedUrl: null,
            decryptedThumbnailUrl: null,
            error: null,
            fetchingSource: false,
            playbackState: VideoNotePlaybackState.PREVIEW,
            currentTimeSeconds: 0,
            loadedDurationSeconds: null,
        });
        this.loadInitialMediaIfVisible();
    }

    public setForExport(forExport?: boolean): void {
        if (this.props.forExport !== forExport) this.updateProps({ forExport });
    }

    public setInhibitInteraction(inhibitInteraction?: boolean): void {
        if (this.props.inhibitInteraction !== inhibitInteraction) this.updateProps({ inhibitInteraction });
    }

    public setMaxDiameter(maxDiameter?: number): void {
        if (this.props.maxDiameter !== maxDiameter) this.updateProps({ maxDiameter });
    }

    public setMediaVisible(mediaVisible: boolean): void {
        if (this.props.mediaVisible === mediaVisible) return;
        this.updateProps({ mediaVisible });
        this.loadInitialMediaIfVisible();
    }

    public setOnPreviewClick(onPreviewClick?: () => void): void {
        this.props = { ...this.props, onPreviewClick };
    }

    public onPreviewClick = (): void => {
        this.props.onPreviewClick?.();
    };

    public onToggle = async (): Promise<void> => {
        switch (this.state.playbackState) {
            case VideoNotePlaybackState.PLAYING:
                this.pause();
                return;
            case VideoNotePlaybackState.PAUSED:
                if (VideoNoteBodyViewModel.canPlay(this.props)) this.startPlaying(false);
                return;
            case VideoNotePlaybackState.PREVIEW:
                await this.playFromPreview();
        }
    };

    public onTimeUpdate = (currentTimeSeconds: number, durationSeconds: number): void => {
        const loadedDurationSeconds =
            Number.isFinite(durationSeconds) && durationSeconds > 0
                ? durationSeconds
                : this.state.loadedDurationSeconds;
        if (this.state.playbackState === VideoNotePlaybackState.PREVIEW) {
            // The silent loop shows the total duration, so only learn the duration from it.
            if (loadedDurationSeconds !== this.state.loadedDurationSeconds) this.updateState({ loadedDurationSeconds });
            return;
        }
        this.updateState({ currentTimeSeconds, loadedDurationSeconds });
    };

    public onEnded = (): void => {
        if (this.state.playbackState !== VideoNotePlaybackState.PLAYING) return;
        this.stopPlaying();
        void MessagePlayer.instance.playAfter(this.props.mxEvent);
    };

    public onCancelUpload = (): void => {
        this.upload?.cancel();
    };

    public onVisibilityChange = (inTimeline: boolean, windowVisible: boolean): void => {
        if (inTimeline !== this.state.inTimeline || windowVisible !== this.state.windowVisible) {
            this.updateState({ inTimeline, windowVisible });
        }
    };

    public onHoverChange = (hovered: boolean): void => {
        if (hovered !== this.state.hovered) this.updateState({ hovered });
    };

    public onFloatingCornerChange = (corner: VideoNoteCorner): void => {
        floatingCorner = corner;
        this.refresh();
    };

    public onStop = (): void => {
        this.stopPlaying();
    };

    /** Pauses the note while it plays with sound, as other media starts. */
    public pause(): void {
        if (this.state.playbackState === VideoNotePlaybackState.PLAYING) {
            this.updateState({ playbackState: VideoNotePlaybackState.PAUSED });
        }
    }

    /** Plays the note with sound from the start, as the message before it ended. */
    public playFromStart(): Promise<void> {
        if (this.state.playbackState !== VideoNotePlaybackState.PREVIEW) this.stopPlaying();
        return this.playFromPreview();
    }

    /** Plays on a note paused with sound, as the player's pane does. */
    public resume(): void {
        if (this.state.playbackState === VideoNotePlaybackState.PAUSED && VideoNoteBodyViewModel.canPlay(this.props)) {
            this.startPlaying(false);
        }
    }

    /** Moves the note playing with sound to this time, as the player's line is dragged. */
    public seekTo(seconds: number): void {
        if (this.state.playbackState === VideoNotePlaybackState.PREVIEW) return;
        const key = (this.state.seek?.key ?? 0) + 1;
        this.updateState({ currentTimeSeconds: seconds, seek: { seconds, key } });
    }

    /** Stops the note playing with sound, back to its silent loop, as the player's close does. */
    public stop(): void {
        if (this.state.playbackState !== VideoNotePlaybackState.PREVIEW) this.stopPlaying();
    }
}
