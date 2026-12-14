/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { logger } from "matrix-js-sdk/src/logger";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { type MediaEventContent } from "matrix-js-sdk/src/types";
import {
    BaseViewModel,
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
    registerVideoNote,
    setPlayingVideoNote,
    type VideoNotePlayer,
} from "../../../telement/video-notes/videoNotePlayback";
import { getInfoDurationSeconds } from "../../../telement/media/getInfoDurationSeconds";
import { formatVideoTime } from "../../../telement/media/formatVideoTime";
import { MessagePlayer } from "../../../telement/player/MessagePlayer";
import { type PlayableVideoNote } from "../../../telement/player/VideoNoteTrack";
import { getPlaybackSpeed, watchPlaybackSpeed } from "../../../telement/media/playbackSpeed";

/** Diameter of a note in the chat, in pixels, whatever the size of pictures. */
const VIDEO_NOTE_DIAMETER = 280;
/** A note grows to this while it plays with sound, as in Telegram for iOS. */
const VIDEO_NOTE_PLAYING_DIAMETER = 360;

/** The corner the last note floated in, which the next one floats in too. */
let floatingCorner: VideoNoteCorner = VideoNoteCorner.TOP_RIGHT;

/** Props for {@link VideoNoteBodyViewModel}. */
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
     * Whether disposing the view model destroys the helper, as one the player made for a message no tile shows.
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
 * View model for a round video note (MSC4546) in the timeline: it loops silently on screen, plays with sound on click,
 * and floats in a corner while it plays scrolled away.
 */
export class VideoNoteBodyViewModel
    extends BaseViewModel<VideoNoteBodyViewSnapshot, VideoNoteBodyViewModelProps>
    implements VideoNoteBodyViewModelInterface, VideoNotePlayer, PlayableVideoNote
{
    private state: InternalState;
    private upload: VideoNoteUpload | null = null;
    private releaseUpload: (() => void) | null = null;
    private unregister: () => void;
    /** A helper a tile brought for the note while it played, which it moves to once it stops. */
    private pendingHelper?: MediaEventHelper;
    private readonly endListeners = new Set<() => void>();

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

    /** Whether the note shows its video, rather than the button to show hidden media. */
    private static showsMedia(props: VideoNoteBodyViewModelProps, upload: VideoNoteUpload | null): boolean {
        return props.mediaVisible || !!upload;
    }

    private static canPlay(props: VideoNoteBodyViewModelProps, upload: VideoNoteUpload | null): boolean {
        return !props.inhibitInteraction && !props.forExport && VideoNoteBodyViewModel.showsMedia(props, upload);
    }

    private static loopsPreview(
        props: VideoNoteBodyViewModelProps,
        state: InternalState,
        upload: VideoNoteUpload | null,
    ): boolean {
        if (!VideoNoteBodyViewModel.canPlay(props, upload) || !state.windowVisible) return false;
        return state.autoplay ? state.inTimeline : state.hovered;
    }

    private static getDurationSeconds(props: VideoNoteBodyViewModelProps, state: InternalState): number | null {
        return getInfoDurationSeconds(props.mxEvent) || state.loadedDurationSeconds;
    }

    private static computeSnapshot(
        props: VideoNoteBodyViewModelProps,
        state: InternalState,
        upload: VideoNoteUpload | null,
    ): VideoNoteBodyViewSnapshot {
        const withSound = state.playbackState !== VideoNotePlaybackState.PREVIEW;
        const diameter = Math.min(
            withSound ? VIDEO_NOTE_PLAYING_DIAMETER : VIDEO_NOTE_DIAMETER,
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

        if (!VideoNoteBodyViewModel.showsMedia(props, upload)) {
            return {
                state: VideoNoteBodyViewState.HIDDEN,
                diameter,
                hiddenButtonLabel: _t("timeline|m.video|show_video"),
            };
        }

        const loopPreview = VideoNoteBodyViewModel.loopsPreview(props, state, upload);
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
                poster = media.thumbnailHttp || undefined;
            }
        }

        const durationSeconds = VideoNoteBodyViewModel.getDurationSeconds(props, state);
        const shownSeconds = withSound ? state.currentTimeSeconds : durationSeconds;

        return {
            state: VideoNoteBodyViewState.READY,
            diameter,
            src,
            poster,
            loopPreview,
            playbackState: state.playbackState,
            progress: durationSeconds ? Math.min(state.currentTimeSeconds / durationSeconds, 1) : 0,
            durationLabel: shownSeconds === null ? undefined : formatVideoTime(shownSeconds),
            playbackSpeed: withSound ? state.playbackSpeed : undefined,
            toggleLabel:
                state.playbackState === VideoNotePlaybackState.PLAYING
                    ? _t("telement|video_note|pause")
                    : _t("telement|video_note|play"),
            upload:
                upload?.state === "uploading"
                    ? { progress: upload.progress, cancelLabel: _t("telement|video_note|cancel_upload") }
                    : undefined,
            floating:
                withSound && !state.inTimeline
                    ? { corner: floatingCorner, stopLabel: _t("telement|video_note|stop") }
                    : undefined,
            seek: withSound ? (state.seek ?? undefined) : undefined,
        };
    }

    private refresh(): void {
        this.snapshot.set(VideoNoteBodyViewModel.computeSnapshot(this.props, this.state, this.upload));
    }

    private updateState(changes: Partial<InternalState>): void {
        const loopedBefore = VideoNoteBodyViewModel.loopsPreview(this.props, this.state, this.upload);
        this.state = { ...this.state, ...changes };
        this.refresh();
        // An encrypted note decrypts its video once it first has to loop
        if (!loopedBefore && VideoNoteBodyViewModel.loopsPreview(this.props, this.state, this.upload)) {
            void this.decryptMedia();
        }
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
        if (this.upload?.state === "cancelled") this.stop();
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
            this.state.decryptedUrl === null &&
            VideoNoteBodyViewModel.loopsPreview(this.props, this.state, this.upload);
        if (this.state.decryptedThumbnailUrl !== null && !needsVideo) return;

        try {
            const decryptedThumbnailUrl = await helper.thumbnailUrl.value;
            const decryptedUrl = needsVideo ? await helper.sourceUrl.value : this.state.decryptedUrl;
            if (!this.isCurrent(event, helper)) return;
            this.updateState({ decryptedThumbnailUrl, decryptedUrl });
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
        // Pause other media, including another note playing with sound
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
        this.backToLoop();
        MessagePlayer.instance.forgetVideoNote(this);
        this.takePendingHelper();
    }

    private backToLoop(): void {
        if (isPlayingVideoNote(this)) setPlayingVideoNote(null);
        this.updateState({ playbackState: VideoNotePlaybackState.PREVIEW, currentTimeSeconds: 0, seek: null });
    }

    /**
     * Moves to the helper a tile brought while the note played, as the tile that played it may have gone and taken
     * its decrypted media with it.
     */
    private takePendingHelper(): void {
        const helper = this.pendingHelper;
        this.pendingHelper = undefined;
        if (this.isDisposed || !helper || helper === this.props.mediaEventHelper) return;
        const replaced = this.props.ownsMediaEventHelper ? this.props.mediaEventHelper : undefined;
        this.props = { ...this.props, ownsMediaEventHelper: false };
        this.setEvent(this.props.mxEvent, helper);
        replaced?.destroy();
    }

    private async playFromPreview(cancel?: AbortSignal): Promise<void> {
        if (!VideoNoteBodyViewModel.canPlay(this.props, this.upload) || this.state.fetchingSource) return;
        if (this.isEncrypted() && this.state.decryptedUrl === null) {
            if (!(await this.decryptSourceForPlayback()) || cancel?.aborted) return;
        }
        this.startPlaying(true);
    }

    public loadInitialMediaIfVisible(): void {
        if (this.props.mediaVisible) void this.decryptMedia();
    }

    public setEvent(mxEvent: MatrixEvent, mediaEventHelper?: MediaEventHelper): void {
        if (this.props.mxEvent === mxEvent && this.props.mediaEventHelper === mediaEventHelper) return;
        // A tile showing the player's note again brings its own helper for the same message: keep playing, and take
        // the helper once it stops
        if (this.props.mxEvent === mxEvent && this.state.playbackState !== VideoNotePlaybackState.PREVIEW) {
            this.pendingHelper = mediaEventHelper;
            return;
        }
        // Cleared before stopping, so that stopping doesn't bring back a helper for the message it showed before
        this.pendingHelper = undefined;
        this.stop();
        const eventChanged = this.props.mxEvent !== mxEvent;
        this.props = { ...this.props, mxEvent, mediaEventHelper };
        if (eventChanged) {
            this.unregister();
            this.unregister = registerVideoNote(mxEvent, this);
            this.watchUpload(getVideoNoteUpload(mxEvent) ?? null);
        }
        this.updateState({
            decryptedUrl: null,
            decryptedThumbnailUrl: null,
            error: null,
            fetchingSource: false,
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
        // Hidden media has no video to play with sound
        if (!VideoNoteBodyViewModel.canPlay(this.props, this.upload)) this.stop();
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
                this.resume();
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

    /**
     * Goes back to the silent loop, still the player's track, so that the player keeps showing it while the next
     * message loads.
     */
    public onEnded = (): void => {
        if (this.state.playbackState !== VideoNotePlaybackState.PLAYING) return;
        this.backToLoop();
        this.takePendingHelper();
        for (const listener of this.endListeners) listener();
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

    /**
     * Plays the note with sound from the start, as the message before it ended.
     * @param cancel Aborts once the note is no longer wanted, which keeps it from starting once it is decrypted.
     */
    public playFromStart(cancel?: AbortSignal): Promise<void> {
        this.stop();
        return this.playFromPreview(cancel);
    }

    /** Calls `listener` when the note played to its end with sound, back in its silent loop. */
    public subscribeToEnd(listener: () => void): () => void {
        this.endListeners.add(listener);
        return () => this.endListeners.delete(listener);
    }

    /**
     * Plays on a note paused with sound, as the player's pane does, or plays it again from the start once it ended
     * while the player still shows it.
     */
    public resume(): void {
        if (this.state.playbackState === VideoNotePlaybackState.PREVIEW) {
            void this.playFromPreview();
        } else if (
            this.state.playbackState === VideoNotePlaybackState.PAUSED &&
            VideoNoteBodyViewModel.canPlay(this.props, this.upload)
        ) {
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
