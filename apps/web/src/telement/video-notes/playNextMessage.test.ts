/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MatrixClient, type MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";
import { mkEvent, stubClient } from "test-utils";

import { PlaybackQueue } from "../../audio/PlaybackQueue";
import { PlaybackManager } from "../../audio/PlaybackManager";
import { playMessageAfter } from "./playNextMessage";
import { pauseVideoNotes, playVideoNote, registerVideoNote, setPlayingVideoNote } from "./videoNotePlayback";

const ROOM = "!room:example.org";

function message(id: string, content: object, type = "m.room.message"): MatrixEvent {
    return mkEvent({ event: true, id, type, room: ROOM, user: "@leo:example.org", content });
}

const note = (id: string): MatrixEvent =>
    message(id, {
        "msgtype": "m.video",
        "body": "Video message.mp4",
        "url": "mxc://a/b",
        "org.interferolog.circle": true,
    });
const voice = (id: string): MatrixEvent =>
    message(id, { "msgtype": "m.audio", "body": "Voice message", "url": "mxc://a/c", "org.matrix.msc3245.voice": {} });
const text = (id: string): MatrixEvent => message(id, { msgtype: "m.text", body: "hi" });
const reaction = (id: string): MatrixEvent =>
    message(id, { "m.relates_to": { rel_type: "m.annotation", event_id: "$x", key: "👍" } }, "m.reaction");

describe("playMessageAfter", () => {
    let client: MatrixClient;
    let events: MatrixEvent[];
    let queuePlay: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        client = stubClient();
        events = [];
        const room = {
            roomId: ROOM,
            getLiveTimeline: () => ({ getEvents: () => events }),
            getThread: () => null,
        } as unknown as Room;
        vi.mocked(client.getRoom).mockReturnValue(room);
        queuePlay = vi.fn().mockReturnValue(true);
        vi.spyOn(PlaybackQueue, "forRoom").mockReturnValue({ play: queuePlay } as unknown as PlaybackQueue);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("plays the next video note, skipping what isn't a message", () => {
        const [first, second] = [note("$1"), note("$2")];
        events = [first, reaction("$r"), second];
        const player = { pause: vi.fn(), playFromStart: vi.fn() };
        const unregister = registerVideoNote(second, player);

        playMessageAfter(client, first);

        expect(player.playFromStart).toHaveBeenCalled();
        unregister();
    });

    it("plays the next voice message", () => {
        const first = note("$1");
        events = [first, voice("$2")];

        playMessageAfter(client, first);

        expect(queuePlay).toHaveBeenCalledWith("$2");
    });

    it("stops at any other message", () => {
        const first = note("$1");
        const later = note("$3");
        events = [first, text("$2"), later];
        const player = { pause: vi.fn(), playFromStart: vi.fn() };
        const unregister = registerVideoNote(later, player);

        playMessageAfter(client, first);

        expect(player.playFromStart).not.toHaveBeenCalled();
        expect(queuePlay).not.toHaveBeenCalled();
        unregister();
    });

    it("does nothing after the last message", () => {
        const first = note("$1");
        events = [first];
        expect(() => playMessageAfter(client, first)).not.toThrow();
    });
});

describe("videoNotePlayback", () => {
    afterEach(() => setPlayingVideoNote(null));

    it("pauses the note playing with sound when any other media starts", () => {
        const player = { pause: vi.fn(), playFromStart: vi.fn() };
        setPlayingVideoNote(player);

        PlaybackManager.instance.pauseAllExcept();

        expect(player.pause).toHaveBeenCalled();
    });

    it("keeps a note in the timeline playable after another view of it, such as its thread's root, goes away", () => {
        const event = note("$1");
        const inTimeline = { pause: vi.fn(), playFromStart: vi.fn() };
        const inThread = { pause: vi.fn(), playFromStart: vi.fn() };
        const unregisterTimeline = registerVideoNote(event, inTimeline);
        const unregisterThread = registerVideoNote(event, inThread);

        expect(playVideoNote(event)).toBe(true);
        expect(inTimeline.playFromStart).toHaveBeenCalledTimes(1);
        expect(inThread.playFromStart).not.toHaveBeenCalled();

        unregisterThread();
        expect(playVideoNote(event)).toBe(true);
        expect(inTimeline.playFromStart).toHaveBeenCalledTimes(2);

        unregisterTimeline();
        expect(playVideoNote(event)).toBe(false);
    });

    it("pauses nothing when no note plays", () => {
        expect(() => pauseVideoNotes()).not.toThrow();
    });
});
