/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { beforeEach, describe, expect, it, vi } from "vitest";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { playDetachedVideoNote } from "./playDetachedVideoNote";

const { notes, helpers, FakeNote, FakeHelper } = vi.hoisted(() => {
    class FakeNote {
        public playing = false;
        public start = Promise.withResolvers<boolean>();
        public dispose = vi.fn();
        public playFromStart = vi.fn(async (): Promise<void> => {
            this.playing = await this.start.promise;
        });
        public constructor(public readonly props: Record<string, unknown>) {
            notes.push(this);
        }
    }
    class FakeHelper {
        public destroy = vi.fn();
        public constructor() {
            helpers.push(this);
        }
    }
    const notes: FakeNote[] = [];
    const helpers: FakeHelper[] = [];
    return { notes, helpers, FakeNote, FakeHelper };
});

vi.mock("../../viewmodels/telement/message-body/VideoNoteBodyViewModel", () => ({ VideoNoteBodyViewModel: FakeNote }));
vi.mock("../../utils/MediaEventHelper", () => ({ MediaEventHelper: FakeHelper }));

describe("playDetachedVideoNote", () => {
    const event = { getId: () => "$note" } as unknown as MatrixEvent;

    beforeEach(() => {
        notes.length = 0;
        helpers.length = 0;
    });

    it("plays the note from a view model of its own, which it keeps while it plays", async () => {
        const playing = playDetachedVideoNote(event, new AbortController().signal);
        await vi.waitFor(() => expect(notes).toHaveLength(1));
        notes[0].start.resolve(true);
        await playing;

        expect(notes[0].props).toEqual({
            mxEvent: event,
            mediaEventHelper: helpers[0],
            ownsMediaEventHelper: true,
            mediaVisible: true,
        });
        expect(notes[0].dispose).not.toHaveBeenCalled();
    });

    it("drops a note that can't play", async () => {
        const playing = playDetachedVideoNote(event, new AbortController().signal);
        await vi.waitFor(() => expect(notes).toHaveLength(1));
        notes[0].start.resolve(false);
        await playing;

        expect(notes[0].dispose).toHaveBeenCalled();
    });

    it("makes no note once the user moved on while it loaded", async () => {
        const cancel = new AbortController();
        cancel.abort();

        await playDetachedVideoNote(event, cancel.signal);

        expect(notes).toHaveLength(0);
    });

    it("drops a note the user moved on from while it decrypts, before it starts, and its decrypted video", async () => {
        const cancel = new AbortController();
        const playing = playDetachedVideoNote(event, cancel.signal);
        await vi.waitFor(() => expect(notes).toHaveLength(1));

        cancel.abort();
        expect(notes[0].dispose).toHaveBeenCalled();
        notes[0].start.resolve(false);
        await playing;

        expect(helpers[0].destroy).toHaveBeenCalled();
    });
});
