/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type MatrixEvent, TypedEventEmitter } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { type Playback, PlaybackState } from "../../audio/Playback";
import { PlaybackManager } from "../../audio/PlaybackManager";
import { MatrixClientPeg } from "../../MatrixClientPeg";
import { UPDATE_EVENT } from "../../stores/AsyncStore";
import { isVoiceMessage } from "../../utils/EventUtils";
import { MediaEventHelper } from "../../utils/MediaEventHelper";
import { getPlaybackSpeed, watchPlaybackSpeed } from "../media/playbackSpeed";
import { isVideoNote } from "../video-notes/isVideoNote";
import { playVideoNote } from "../video-notes/videoNotePlayback";
import { playDetachedVideoNote } from "./playDetachedVideoNote";
import { type PlayerTrack, type PlayerTrackListener } from "./PlayerTrack";
import { VoiceTrack } from "./VoiceTrack";
import { type PlayableVideoNote, VideoNoteTrack } from "./VideoNoteTrack";

export enum MessagePlayerEvent {
    /** The track changed, started or stopped playing, or moved. */
    Update = "update",
}

type MessagePlayerEventHandlers = {
    [MessagePlayerEvent.Update]: () => void;
};

/** Whether the player plays this event: a voice or a round video message that can be shown. */
function isPlayable(event: MatrixEvent): boolean {
    if (event.isRedacted() || event.isDecryptionFailure()) return false;
    return isVoiceMessage(event) || isVideoNote(event.getContent());
}

/** The events of the timeline the message is in: its thread's, or its room's. */
function timelineOf(client: MatrixClient, event: MatrixEvent): MatrixEvent[] {
    const room = client.getRoom(event.getRoomId());
    if (!room) return [];
    const threadId = event.isThreadRoot ? undefined : event.threadRootId;
    if (threadId) return room.getThread(threadId)?.liveTimeline.getEvents() ?? [];
    return room.getLiveTimeline().getEvents();
}

/**
 * Telement: the player of voice and video messages, which Telegram shows in a pane under the chat's header. It holds
 * the message that plays, whichever view started it, so that it keeps playing in other chats and screens; plays the
 * next voice or video message of its chat when it ends, skipping other messages, up to the newest; plays them all at
 * the speed this device keeps; and answers the system's media keys and Now Playing.
 */
export class MessagePlayer
    extends TypedEventEmitter<MessagePlayerEvent, MessagePlayerEventHandlers>
    implements PlayerTrackListener
{
    private static internalInstance?: MessagePlayer;

    private current: PlayerTrack | null = null;
    private readonly followed = new WeakSet<Playback>();
    private speed = getPlaybackSpeed();
    /** The event whose message the system's Now Playing describes, so that it is told again only for another. */
    private describedEvent?: MatrixEvent;

    public static get instance(): MessagePlayer {
        MessagePlayer.internalInstance ??= new MessagePlayer(() => MatrixClientPeg.safeGet());
        return MessagePlayer.internalInstance;
    }

    /**
     * @param getClient The client whose rooms hold the messages.
     */
    public constructor(private readonly getClient: () => MatrixClient) {
        super();
        watchPlaybackSpeed((speed) => {
            this.speed = speed;
            this.current?.setRate(speed);
            this.changed();
        });
        this.listenToMediaKeys();
    }

    /** The message that plays or is paused, if any. */
    public get track(): PlayerTrack | null {
        return this.current;
    }

    /** How fast voice and video messages play, as a multiple of their own speed. */
    public get playbackSpeed(): number {
        return this.speed;
    }

    /** Whether there is a voice or video message before the track in its chat. */
    public get hasPrevious(): boolean {
        return !!this.current && !!this.neighbour(this.current.event, -1);
    }

    /** Whether there is a voice or video message after the track in its chat. */
    public get hasNext(): boolean {
        return !!this.current && !!this.neighbour(this.current.event, 1);
    }

    /**
     * Follows the playback of a voice message that a view shows, which becomes the player's track once it plays.
     * @param event The voice message.
     * @param playback Its playback.
     */
    public followVoice(event: MatrixEvent, playback: Playback): void {
        if (this.followed.has(playback)) return;
        this.followed.add(playback);
        playback.on(UPDATE_EVENT, (state: PlaybackState) => {
            if (state !== PlaybackState.Playing) return;
            if (this.current instanceof VoiceTrack && this.current.plays(playback)) return;
            this.setTrack(new VoiceTrack(event, playback, this));
        });
    }

    /**
     * Takes a round video message that started playing with sound, from any view, and keeps its view model while it
     * plays, so that it plays on, floating, in other chats.
     */
    public followVideoNote(note: PlayableVideoNote): void {
        if (this.current instanceof VideoNoteTrack && this.current.note === note) return;
        this.setTrack(new VideoNoteTrack(note, this));
    }

    /** Lets go of a round video message that stopped playing with sound. */
    public forgetVideoNote(note: PlayableVideoNote): void {
        if (this.current instanceof VideoNoteTrack && this.current.note === note) this.setTrack(null);
    }

    /** The view model of the round video message the player plays, if it is this event's. */
    public videoNoteFor(eventId: string | undefined): PlayableVideoNote | undefined {
        const track = this.current;
        return track instanceof VideoNoteTrack && eventId && track.event.getId() === eventId ? track.note : undefined;
    }

    /** Plays or pauses the track. */
    public toggle = async (): Promise<void> => {
        const track = this.current;
        if (!track) return;
        if (track.playing) await track.pause();
        else await track.play();
    };

    /** Moves the track to this time. */
    public seek = async (seconds: number): Promise<void> => {
        await this.current?.seek(seconds);
    };

    /** Plays the voice or video message before the track in its chat. */
    public previous = async (): Promise<void> => {
        const previous = this.current && this.neighbour(this.current.event, -1);
        if (previous) await this.playEvent(previous);
    };

    /** Plays the voice or video message after the track in its chat. */
    public next = async (): Promise<void> => {
        const next = this.current && this.neighbour(this.current.event, 1);
        if (next) await this.playEvent(next);
    };

    /** Stops the track and closes the player. */
    public close = (): void => {
        this.setTrack(null);
    };

    /**
     * Plays the voice or video message after this one in its chat, as when this one ended, or closes the player if
     * there is none.
     */
    public async playAfter(event: MatrixEvent): Promise<void> {
        const next = this.neighbour(event, 1);
        if (next) await this.playEvent(next);
        else this.setTrack(null);
    }

    /** Plays a voice or video message from where it was left. */
    public async playEvent(event: MatrixEvent): Promise<void> {
        if (isVideoNote(event.getContent())) {
            // A round video message the timeline shows plays there, and becomes the track as it starts; another
            // plays floating, from a view model of the player's own
            if (!playVideoNote(event)) await playDetachedVideoNote(event);
            return;
        }
        const playback = await this.loadVoice(event);
        if (!playback) return;
        this.followVoice(event, playback);
        this.setTrack(new VoiceTrack(event, playback, this));
        // The track holds its own share now
        PlaybackManager.instance.releasePlayback(playback);
        await this.current?.play();
    }

    public onTrackChange(track: PlayerTrack): void {
        if (track === this.current) this.changed();
    }

    public onTrackEnd(track: PlayerTrack): void {
        if (track === this.current) void this.playAfter(track.event);
    }

    /** The playback of a voice message: the one its views share, or a new one from its file. */
    private async loadVoice(event: MatrixEvent): Promise<Playback | undefined> {
        const eventId = event.getId();
        if (!eventId) return undefined;
        const shared = PlaybackManager.instance.acquireEventPlayback(eventId);
        if (shared) return shared;
        const helper = new MediaEventHelper(event);
        try {
            const buffer = await (await helper.sourceBlob.value).arrayBuffer();
            const audio = event.getContent()["org.matrix.msc1767.audio"];
            const waveform = audio?.waveform?.map((sample: number) => sample / 1024);
            const playback = PlaybackManager.instance.createEventPlayback(eventId, buffer, waveform);
            playback.clockInfo.populatePlaceholdersFrom(event);
            return playback;
        } catch (e) {
            logger.warn("Couldn't load a voice message to play", e);
            return undefined;
        } finally {
            helper.destroy();
        }
    }

    /** The nearest voice or video message before (-1) or after (1) this one in its chat. */
    private neighbour(event: MatrixEvent, step: 1 | -1): MatrixEvent | undefined {
        const events = timelineOf(this.getClient(), event);
        const index = events.findIndex((candidate) => candidate.getId() === event.getId());
        if (index < 0) return undefined;
        for (let i = index + step; i >= 0 && i < events.length; i += step) {
            if (isPlayable(events[i])) return events[i];
        }
        return undefined;
    }

    private setTrack(track: PlayerTrack | null): void {
        const previous = this.current;
        if (track === previous) return;
        this.current = track;
        track?.setRate(this.speed);
        previous?.release();
        this.changed();
    }

    private changed(): void {
        this.describeToSystem();
        this.emit(MessagePlayerEvent.Update);
    }

    /** The system's media keys and Now Playing, where the browser offers them, control the track. */
    private listenToMediaKeys(): void {
        const session = globalThis.navigator?.mediaSession;
        if (!session) return;
        const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
            ["play", () => void this.current?.play()],
            ["pause", () => void this.current?.pause()],
            ["previoustrack", () => void this.previous()],
            ["nexttrack", () => void this.next()],
            ["seekto", (details) => void (details.seekTime !== undefined && this.seek(details.seekTime))],
            ["stop", () => this.close()],
        ];
        for (const [action, handler] of handlers) {
            try {
                session.setActionHandler(action, handler);
            } catch {
                // A browser without this action leaves it to its own controls
            }
        }
    }

    /** Tells the system what plays, for its Now Playing. */
    private describeToSystem(): void {
        const session = globalThis.navigator?.mediaSession;
        if (!session) return;
        const track = this.current;
        if (!track) {
            this.describedEvent = undefined;
            session.metadata = null;
            session.playbackState = "none";
            return;
        }
        if (this.describedEvent !== track.event && typeof MediaMetadata !== "undefined") {
            this.describedEvent = track.event;
            const room = this.getClient().getRoom(track.event.getRoomId());
            session.metadata = new MediaMetadata({
                title: track.event.sender?.name ?? track.event.getSender() ?? "",
                artist: room?.name ?? "",
            });
        }
        session.playbackState = track.playing ? "playing" : "paused";
        if (track.durationSeconds > 0 && typeof session.setPositionState === "function") {
            try {
                session.setPositionState({
                    duration: track.durationSeconds,
                    playbackRate: this.speed,
                    position: Math.min(track.positionSeconds, track.durationSeconds),
                });
            } catch {
                // A position the browser refuses, as while the length is still being found, is left out
            }
        }
    }
}
