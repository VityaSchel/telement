/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import EventEmitter from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MatrixClient, type MatrixEvent, MatrixEventEvent, RoomEvent } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import { findLast } from "lodash";

import { MessagePlayer, MessagePlayerEvent } from "./MessagePlayer";
import { type Playback, PlaybackState } from "../../audio/Playback";
import { PlaybackManager } from "../../audio/PlaybackManager";
import { MockedPlayback } from "../../audio/__mocks__";
import { Action } from "../../dispatcher/actions";
import defaultDispatcher from "../../dispatcher/dispatcher";
import { getMediaVisibility } from "../../utils/media/mediaVisibility";
import { registerVideoNote } from "../video-notes/videoNotePlayback";
import { playDetachedVideoNote } from "./playDetachedVideoNote";
import { type PlayableVideoNote } from "./VideoNoteTrack";

let speedWatcher: ((speed: number) => void) | undefined;
let download: () => Promise<Blob>;
vi.mock("./playDetachedVideoNote", () => ({ playDetachedVideoNote: vi.fn() }));
vi.mock("../../utils/media/mediaVisibility", () => ({ getMediaVisibility: vi.fn() }));
vi.mock("../../dispatcher/dispatcher");

vi.mock("../../utils/MediaEventHelper", () => ({
    MediaEventHelper: class {
        public get sourceBlob(): { value: Promise<Blob> } {
            return { value: download() };
        }
        public destroy(): void {}
    },
}));

vi.mock("../media/playbackSpeed", () => ({
    getPlaybackSpeed: () => 1.5,
    watchPlaybackSpeed: (callback: (speed: number) => void) => {
        speedWatcher = callback;
        return () => {};
    },
}));

function message(id: string, content: Record<string, unknown>, fields: Record<string, unknown> = {}): MatrixEvent {
    return {
        getId: () => id,
        getType: () => "m.room.message",
        getContent: () => content,
        getRoomId: () => "!room:example.org",
        getSender: () => "@leo:example.org",
        sender: { name: "Leo" },
        isRedacted: () => false,
        isDecryptionFailure: () => false,
        isThreadRoot: false,
        threadRootId: undefined,
        ...fields,
    } as unknown as MatrixEvent;
}

const voice = (id: string, fields?: Record<string, unknown>, content?: Record<string, unknown>): MatrixEvent =>
    message(
        id,
        { "msgtype": "m.audio", "org.matrix.msc3245.voice": {}, "url": `mxc://example.org/${id}`, ...content },
        fields,
    );
const note = (id: string): MatrixEvent =>
    message(id, { "msgtype": "m.video", "org.interferolog.circle": true, "url": `mxc://example.org/${id}` });
const text = (id: string): MatrixEvent => message(id, { msgtype: "m.text", body: "Nice view" });

describe("MessagePlayer", () => {
    let events: MatrixEvent[];
    let threadEvents: MatrixEvent[];
    let client: EventEmitter;
    let player: MessagePlayer;
    let playbacks: Map<string, MockedPlayback>;
    let session: {
        metadata: unknown;
        playbackState: string;
        setActionHandler: ReturnType<typeof vi.fn>;
        setPositionState: ReturnType<typeof vi.fn>;
    };

    /** What the system's media key for this action does now: the player's handler, or null for the browser's own. */
    const handler = (action: string): ((details?: unknown) => void) | null =>
        findLast(session.setActionHandler.mock.calls, ([name]) => name === action)?.[1] ?? null;

    beforeEach(() => {
        events = [];
        threadEvents = [];
        playbacks = new Map();
        download = () => Promise.reject(new Error("No file to download in this test"));
        session = { metadata: null, playbackState: "none", setActionHandler: vi.fn(), setPositionState: vi.fn() };
        vi.stubGlobal("navigator", { ...navigator, mediaSession: session });
        vi.stubGlobal(
            "MediaMetadata",
            class {
                public constructor(public readonly init: Record<string, string>) {}
            },
        );
        vi.spyOn(PlaybackManager.instance, "holdPlayback").mockReturnValue(true);
        vi.spyOn(PlaybackManager.instance, "releasePlayback").mockImplementation(() => {});
        vi.spyOn(PlaybackManager.instance, "acquireEventPlayback").mockImplementation(
            (eventId) => playbacks.get(eventId) as unknown as Playback | undefined,
        );
        vi.mocked(getMediaVisibility).mockReturnValue(true);
        const room = {
            name: "Trip to Lisbon",
            getLiveTimeline: () => ({ getEvents: () => events }),
            getThread: (id: string) => (id === "$root" ? { liveTimeline: { getEvents: () => threadEvents } } : null),
        };
        client = Object.assign(new EventEmitter(), { getRoom: () => room });
        player = new MessagePlayer(() => client as unknown as MatrixClient);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    /** A voice message whose view shows it, with its playback ready. */
    function shown(event: MatrixEvent): MockedPlayback {
        const playback = new MockedPlayback(PlaybackState.Stopped, 10, 0);
        playbacks.set(event.getId()!, playback);
        player.followVoice(event, playback as unknown as Playback);
        return playback;
    }

    it("takes a voice message once it plays, at the device's speed, holding its playback for other chats", () => {
        const first = voice("$first");
        events = [first];
        const playback = shown(first);
        const onUpdate = vi.fn();
        player.on(MessagePlayerEvent.Update, onUpdate);

        expect(player.track).toBeNull();
        playback.setState(PlaybackState.Playing);

        expect(player.track).toMatchObject({ event: first, kind: "voice", playing: true, durationSeconds: 10 });
        expect(playback.rate).toBe(1.5);
        expect(PlaybackManager.instance.holdPlayback).toHaveBeenCalledWith(playback);
        expect(onUpdate).toHaveBeenCalled();
        expect(session.metadata).toMatchObject({ init: { title: "Leo", artist: "Trip to Lisbon" } });
        expect(session.playbackState).toBe("playing");
    });

    it("plays the next voice message of the chat when one ends, skipping text, up to the newest, then closes", async () => {
        const [first, second] = [voice("$first"), voice("$second")];
        events = [first, text("$text"), second, text("$last")];
        const firstPlayback = shown(first);
        const secondPlayback = shown(second);
        firstPlayback.setState(PlaybackState.Playing);
        expect(player.hasNext).toBe(true);
        expect(player.hasPrevious).toBe(false);

        firstPlayback.setState(PlaybackState.Stopped);
        await vi.waitFor(() => expect(secondPlayback.play).toHaveBeenCalled());
        expect(player.track?.event).toBe(second);
        expect(secondPlayback.rate).toBe(1.5);
        expect(PlaybackManager.instance.releasePlayback).toHaveBeenCalledWith(firstPlayback);
        expect(player.hasNext).toBe(false);
        expect(player.hasPrevious).toBe(true);

        secondPlayback.setState(PlaybackState.Playing);
        secondPlayback.setState(PlaybackState.Stopped);
        await vi.waitFor(() => expect(player.track).toBeNull());
        expect(session.playbackState).toBe("none");
    });

    it("doesn't take a message's end for a playback getting ready", async () => {
        const [first, second] = [voice("$first"), voice("$second")];
        events = [first, second];
        const playback = new MockedPlayback(PlaybackState.Decoding, 10, 0);
        playbacks.set("$first", playback);
        const secondPlayback = shown(second);
        await player.playEvent(first);
        expect(playback.prepare).toHaveBeenCalled();

        // prepare() reports the end of its decoding as Stopped
        playback.setState(PlaybackState.Stopped);
        await new Promise((resolve) => setTimeout(resolve));

        expect(player.track?.event).toBe(first);
        expect(secondPlayback.play).not.toHaveBeenCalled();
    });

    it("downloads the next voice message that no view shows, with the waveform it carries", async () => {
        const first = voice("$first");
        const second = voice("$second", {}, { "org.matrix.msc1767.audio": { waveform: [0, 512, 1024] } });
        events = [first, second];
        const firstPlayback = shown(first);
        const buffer = new ArrayBuffer(8);
        download = () => Promise.resolve({ arrayBuffer: () => Promise.resolve(buffer) } as unknown as Blob);
        const secondPlayback = new MockedPlayback(PlaybackState.Decoding, 10, 0);
        vi.spyOn(PlaybackManager.instance, "createEventPlayback").mockReturnValue(
            secondPlayback as unknown as Playback,
        );
        firstPlayback.setState(PlaybackState.Playing);

        firstPlayback.setState(PlaybackState.Stopped);

        await vi.waitFor(() => expect(secondPlayback.play).toHaveBeenCalled());
        expect(PlaybackManager.instance.createEventPlayback).toHaveBeenCalledWith("$second", buffer, [0, 0.5, 1]);
        expect(secondPlayback.prepare).toHaveBeenCalled();
        expect(player.track?.event).toBe(second);
    });

    it("keeps the track when the next voice message's file can't be downloaded", async () => {
        const [first, second] = [voice("$first"), voice("$second")];
        events = [first, second];
        shown(first).setState(PlaybackState.Playing);
        const createEventPlayback = vi.spyOn(PlaybackManager.instance, "createEventPlayback");
        const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});

        await player.next();

        expect(warn).toHaveBeenCalled();
        expect(createEventPlayback).not.toHaveBeenCalled();
        expect(player.track?.event).toBe(first);
    });

    it("steps through the voice messages of a thread, not its room's", async () => {
        const [first, second] = [
            voice("$first", { threadRootId: "$root" }),
            voice("$second", { threadRootId: "$root" }),
        ];
        events = [voice("$room")];
        threadEvents = [first, second];
        shown(first).setState(PlaybackState.Playing);
        const secondPlayback = shown(second);
        expect(player.hasPrevious).toBe(false);
        expect(player.hasNext).toBe(true);

        await player.next();

        expect(player.track?.event).toBe(second);
        expect(secondPlayback.play).toHaveBeenCalled();
    });

    it("skips redacted and undecryptable messages", async () => {
        const [first, last] = [voice("$first"), voice("$last")];
        const redacted = voice("$redacted", { isRedacted: () => true });
        const undecryptable = voice("$undecryptable", { isDecryptionFailure: () => true });
        events = [first, redacted, undecryptable];
        shown(redacted);
        shown(undecryptable);
        shown(first).setState(PlaybackState.Playing);
        expect(player.hasNext).toBe(false);

        events = [first, redacted, undecryptable, last];
        const lastPlayback = shown(last);
        await player.next();

        expect(player.track?.event).toBe(last);
        expect(lastPlayback.play).toHaveBeenCalled();
    });

    it("steps to the previous and next voice message, and closes, leaving the message to its view", async () => {
        const [first, second] = [voice("$first"), voice("$second")];
        events = [first, second];
        const firstPlayback = shown(first);
        const secondPlayback = shown(second);
        secondPlayback.setState(PlaybackState.Playing);

        await player.previous();
        expect(player.track?.event).toBe(first);
        expect(firstPlayback.play).toHaveBeenCalled();
        await player.next();
        expect(player.track?.event).toBe(second);

        player.close();
        expect(player.track).toBeNull();
        expect(PlaybackManager.instance.releasePlayback).toHaveBeenCalledWith(secondPlayback);
    });

    it("plays the round video message that follows where the timeline shows it, else one of its own", async () => {
        const [first, shownNote, hiddenNote] = [voice("$first"), note("$shown"), note("$hidden")];
        events = [first, shownNote, hiddenNote];
        const playback = shown(first);
        const noteView = { pause: vi.fn(), playFromStart: vi.fn() };
        const unregister = registerVideoNote(shownNote, noteView);
        playback.setState(PlaybackState.Playing);

        playback.setState(PlaybackState.Stopped);
        await vi.waitFor(() => expect(noteView.playFromStart).toHaveBeenCalled());
        unregister();

        await player.playEvent(hiddenNote);
        expect(playDetachedVideoNote).toHaveBeenCalledWith(hiddenNote, expect.any(AbortSignal));
    });

    it("keeps a round video message that plays with sound, as the track, until it stops or another plays", () => {
        const shownNote = note("$shown");
        events = [shownNote, voice("$after")];
        let listener: () => void = () => {};
        const view = {
            event: shownNote,
            playing: true,
            currentTimeSeconds: 2,
            durationSeconds: 8,
            subscribe: vi.fn((callback: () => void) => {
                listener = callback;
                return () => {};
            }),
            subscribeToEnd: vi.fn(() => () => {}),
            resume: vi.fn(),
            pause: vi.fn(),
            seekTo: vi.fn(),
            stop: vi.fn(),
            dispose: vi.fn(),
        } satisfies PlayableVideoNote;
        const onUpdate = vi.fn();
        player.on(MessagePlayerEvent.Update, onUpdate);

        player.followVideoNote(view);
        expect(player.track).toMatchObject({ kind: "video", event: shownNote, playing: true, positionSeconds: 2 });
        expect(player.videoNoteFor("$shown")).toBe(view);
        expect(player.videoNoteFor("$after")).toBeUndefined();
        expect(player.hasNext).toBe(true);
        listener();
        expect(onUpdate).toHaveBeenCalledTimes(2);

        void player.seek(5);
        expect(view.seekTo).toHaveBeenCalledWith(5);
        void player.toggle();
        expect(view.pause).toHaveBeenCalled();

        // Stopping it from its floating circle lets go of it, which no tile shows, so it goes
        player.forgetVideoNote(view);
        expect(player.track).toBeNull();
        expect(view.stop).toHaveBeenCalled();
        expect(view.dispose).toHaveBeenCalled();
    });

    it("keeps a round video message that ended as the track until the next message replaces it", async () => {
        const [ended, next] = [note("$ended"), voice("$next")];
        events = [ended, next];
        let onEnd: () => void = () => {};
        const view = {
            event: ended,
            playing: true as boolean,
            currentTimeSeconds: 8,
            durationSeconds: 8,
            subscribe: vi.fn(() => () => {}),
            subscribeToEnd: vi.fn((callback: () => void) => {
                onEnd = callback;
                return () => {};
            }),
            resume: vi.fn(),
            pause: vi.fn(),
            seekTo: vi.fn(),
            stop: vi.fn(),
            dispose: vi.fn(),
        } satisfies PlayableVideoNote;
        const file = Promise.withResolvers<Blob>();
        download = () => file.promise;
        const nextPlayback = new MockedPlayback(PlaybackState.Stopped, 10, 0);
        vi.spyOn(PlaybackManager.instance, "createEventPlayback").mockReturnValue(nextPlayback as unknown as Playback);
        player.followVideoNote(view);

        view.playing = false;
        onEnd();
        expect(player.track).toMatchObject({ kind: "video", event: ended, playing: false });
        expect(view.dispose).not.toHaveBeenCalled();

        file.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) } as unknown as Blob);
        await vi.waitFor(() => expect(player.track).toMatchObject({ kind: "voice", event: next }));
        // No tile shows the note that ended, so it goes once the next message replaces it
        expect(view.dispose).toHaveBeenCalled();
    });

    it("plays at the speed the device changes to", () => {
        const first = voice("$first");
        events = [first];
        const playback = shown(first);
        playback.setState(PlaybackState.Playing);

        speedWatcher!(2);

        expect(playback.rate).toBe(2);
        expect(player.playbackSpeed).toBe(2);
    });

    it("answers the system's media keys", async () => {
        const [first, second] = [voice("$first"), voice("$second")];
        events = [first, second];
        const firstPlayback = shown(first);
        const secondPlayback = shown(second);
        firstPlayback.setState(PlaybackState.Playing);

        handler("pause")!();
        expect(firstPlayback.pause).toHaveBeenCalled();
        handler("seekto")!({ seekTime: 4 });
        expect(firstPlayback.skipTo).toHaveBeenCalledWith(4);
        handler("nexttrack")!();
        await vi.waitFor(() => expect(secondPlayback.play).toHaveBeenCalled());
        handler("stop")!();
        expect(player.track).toBeNull();
    });

    it("leaves the media keys to the browser while it plays nothing, and pause while the track is paused", () => {
        const first = voice("$first");
        events = [first];
        const playback = shown(first);
        const actions = ["play", "pause", "previoustrack", "nexttrack", "seekto", "stop"];
        expect(session.setActionHandler).not.toHaveBeenCalled();

        playback.setState(PlaybackState.Playing);
        expect(actions.map(handler).every(Boolean)).toBe(true);

        // An audio file or video that paused the track is paused by the browser's own pause
        playback.setState(PlaybackState.Paused);
        expect(handler("pause")).toBeNull();
        expect(handler("play")).not.toBeNull();

        const registrations = session.setActionHandler.mock.calls.length;
        playback.liveData.update([1, 10]);
        expect(session.setActionHandler).toHaveBeenCalledTimes(registrations);

        player.close();
        expect(actions.map(handler)).toEqual(actions.map(() => null));
    });

    it.each([Action.OnLoggedOut, Action.ClientNotViable])(
        "closes as the session ends (%s), letting go of the playback",
        (action) => {
            const first = voice("$first");
            events = [first];
            const playback = shown(first);
            playback.setState(PlaybackState.Playing);

            const onAction = vi.mocked(defaultDispatcher.register).mock.calls.at(-1)![0];
            onAction({ action });

            expect(player.track).toBeNull();
            expect(playback.pause).toHaveBeenCalled();
            expect(PlaybackManager.instance.releasePlayback).toHaveBeenCalledWith(playback);
        },
    );

    it("stays closed when the next voice message finishes downloading after the user closed it", async () => {
        const [first, second] = [voice("$first"), voice("$second")];
        events = [first, second];
        shown(first).setState(PlaybackState.Playing);
        const file = Promise.withResolvers<Blob>();
        download = () => file.promise;
        const secondPlayback = new MockedPlayback(PlaybackState.Decoding, 10, 0);
        vi.spyOn(PlaybackManager.instance, "createEventPlayback").mockReturnValue(
            secondPlayback as unknown as Playback,
        );

        const next = player.next();
        player.close();
        file.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) } as unknown as Blob);
        await next;

        expect(player.track).toBeNull();
        expect(secondPlayback.play).not.toHaveBeenCalled();
        expect(PlaybackManager.instance.releasePlayback).toHaveBeenCalledWith(secondPlayback);
    });

    it("cancels a round video message that loads floating once the user closes the player", async () => {
        const [first, floatingNote] = [voice("$first"), note("$floating")];
        events = [first, floatingNote];
        shown(first).setState(PlaybackState.Playing);

        await player.next();
        const cancel = vi.mocked(playDetachedVideoNote).mock.calls.at(-1)![1];
        expect(cancel.aborted).toBe(false);

        player.close();
        expect(cancel.aborted).toBe(true);
    });

    it("cancels a round video message that the timeline shows, still decrypting, once the user closes the player", async () => {
        const [first, shownNote] = [voice("$first"), note("$shown")];
        events = [first, shownNote];
        shown(first).setState(PlaybackState.Playing);
        const noteView = { pause: vi.fn(), playFromStart: vi.fn((_cancel?: AbortSignal) => {}) };
        const unregister = registerVideoNote(shownNote, noteView);

        await player.next();
        unregister();
        const cancel = noteView.playFromStart.mock.calls[0][0]!;
        expect(cancel.aborted).toBe(false);

        player.close();
        expect(cancel.aborted).toBe(true);
    });

    it("plays a voice message that a view is still decoding once it's ready, unless the player closed meanwhile", async () => {
        const [first, second] = [voice("$first"), voice("$second")];
        events = [first, second];
        const preparing = (event: MatrixEvent): MockedPlayback => {
            const playback = new MockedPlayback(PlaybackState.Preparing, 10, 0);
            playbacks.set(event.getId()!, playback);
            return playback;
        };
        const ready = (playback: MockedPlayback): void => {
            playback.setState(PlaybackState.Stopped);
            playback.emit(PlaybackState.Stopped);
        };

        const firstPlayback = preparing(first);
        const playingFirst = player.playEvent(first);
        await vi.waitFor(() => expect(player.track?.event).toBe(first));
        expect(firstPlayback.play).not.toHaveBeenCalled();
        ready(firstPlayback);
        await playingFirst;
        expect(firstPlayback.play).toHaveBeenCalled();

        const secondPlayback = preparing(second);
        const playingSecond = player.playEvent(second);
        await vi.waitFor(() => expect(player.track?.event).toBe(second));
        player.close();
        ready(secondPlayback);
        await playingSecond;
        expect(secondPlayback.play).not.toHaveBeenCalled();
    });

    it("skips round video messages whose media the user hides", async () => {
        const [first, hiddenNote, last] = [voice("$first"), note("$hidden"), voice("$last")];
        vi.mocked(getMediaVisibility).mockImplementation((event) => event !== hiddenNote);
        vi.mocked(playDetachedVideoNote).mockClear();
        events = [first, hiddenNote];
        const firstPlayback = shown(first);
        firstPlayback.setState(PlaybackState.Playing);
        expect(player.hasNext).toBe(false);
        expect(getMediaVisibility).toHaveBeenCalledWith(hiddenNote, client);

        events = [first, hiddenNote, last];
        const lastPlayback = shown(last);
        expect(player.hasNext).toBe(true);
        await player.next();
        expect(player.track?.event).toBe(last);

        await player.previous();
        expect(player.track?.event).toBe(first);
        firstPlayback.setState(PlaybackState.Playing);
        firstPlayback.setState(PlaybackState.Stopped);
        await vi.waitFor(() => expect(lastPlayback.play).toHaveBeenCalledTimes(2));
        expect(playDetachedVideoNote).not.toHaveBeenCalled();
    });

    it("finds the message after a paused one as it arrives or decrypts in its chat", () => {
        const [first, second] = [voice("$first"), voice("$second")];
        events = [first];
        const playback = shown(first);
        playback.setState(PlaybackState.Playing);
        playback.setState(PlaybackState.Paused);
        const onUpdate = vi.fn();
        player.on(MessagePlayerEvent.Update, onUpdate);

        client.emit(RoomEvent.Timeline, message("$elsewhere", {}, { getRoomId: () => "!other:example.org" }));
        expect(onUpdate).not.toHaveBeenCalled();

        events = [first, second];
        client.emit(RoomEvent.Timeline, second);
        expect(onUpdate).toHaveBeenCalledTimes(1);
        expect(player.hasNext).toBe(true);
        client.emit(MatrixEventEvent.Decrypted, second);
        expect(onUpdate).toHaveBeenCalledTimes(2);

        player.close();
        expect(client.listenerCount(RoomEvent.Timeline)).toBe(0);
        expect(client.listenerCount(MatrixEventEvent.Decrypted)).toBe(0);
    });
});
