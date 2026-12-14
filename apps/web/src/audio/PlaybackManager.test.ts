/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { beforeEach, describe, expect, it, vi } from "vitest";

import { PlaybackManager } from "./PlaybackManager";
import { type Playback, PlaybackState } from "./Playback";
import { MockedPlayback } from "./__mocks__";

describe("PlaybackManager", () => {
    let manager: PlaybackManager;

    beforeEach(() => {
        manager = new PlaybackManager();
        vi.spyOn(manager, "createPlaybackInstance").mockImplementation(
            () => new MockedPlayback(PlaybackState.Stopped, 0, 0) as unknown as Playback,
        );
    });

    it("shares an event's playback between its views and destroys it once the last share is given back", () => {
        const playback = manager.createEventPlayback("$e", new ArrayBuffer(8));
        expect(manager.acquireEventPlayback("$e")).toBe(playback);
        expect(manager.holdPlayback(playback)).toBe(true);

        manager.releasePlayback(playback);
        manager.releasePlayback(playback);
        expect(playback.destroy).not.toHaveBeenCalled();
        manager.releasePlayback(playback);

        expect(playback.destroy).toHaveBeenCalledTimes(1);
        expect(manager.acquireEventPlayback("$e")).toBeUndefined();
    });

    it("leaves a playback that isn't an event's to its view, destroying it once released", () => {
        const playback = manager.createPlaybackInstance(new ArrayBuffer(8));

        expect(manager.holdPlayback(playback)).toBe(false);
        manager.releasePlayback(playback);

        expect(playback.destroy).toHaveBeenCalledTimes(1);
    });
});
