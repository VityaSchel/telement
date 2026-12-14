/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MatrixClient, type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { MessagePlayer, MessagePlayerEvent } from "./MessagePlayer";
import { type Playback, PlaybackState } from "../../audio/Playback";
import { PlaybackManager } from "../../audio/PlaybackManager";
import { MockedPlayback } from "../../audio/__mocks__";
import { registerVideoNote } from "../video-notes/videoNotePlayback";
import { playDetachedVideoNote } from "./playDetachedVideoNote";
import { type PlayableVideoNote } from "./VideoNoteTrack";

let speedWatcher: ((speed: number) => void) | undefined;
let download: () => Promise<Blob>;
vi.mock("./playDetachedVideoNote", () => ({ playDetachedVideoNote: vi.fn() }));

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
    let player: MessagePlayer;
    let playbacks: Map<string, MockedPlayback>;
    let session: {
        metadata: unknown;
        playbackState: string;
        setActionHandler: ReturnType<typeof vi.fn>;
        setPositionState: ReturnType<typeof vi.fn>;
    };

    const handler = (action: string): ((details?: unknown) => void) =>
        session.setActionHandler.mock.calls.find(([name]) => name === action)![1];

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
        const room = {
            name: "Trip to Lisbon",
            getLiveTimeline: () => ({ getEvents: () => events }),
            getThread: (id: string) => (id === "$root" ? { liveTimeline: { getEvents: () => threadEvents } } : null),
        };
        player = new MessagePlayer(() => ({ getRoom: () => room }) as unknown as MatrixClient);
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
        expect(playDetachedVideoNote).toHaveBeenCalledWith(hiddenNote);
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

        handler("pause")();
        expect(firstPlayback.pause).toHaveBeenCalled();
        handler("seekto")({ seekTime: 4 });
        expect(firstPlayback.skipTo).toHaveBeenCalledWith(4);
        handler("nexttrack")();
        await vi.waitFor(() => expect(secondPlayback.play).toHaveBeenCalled());
        handler("stop")();
        expect(player.track).toBeNull();
    });
});
