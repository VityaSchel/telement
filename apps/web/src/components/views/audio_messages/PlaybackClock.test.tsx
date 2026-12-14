/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React, { createRef } from "react";
import { act, render, screen } from "test-utils-rtl";
import { createTestPlayback } from "test-utils/audio";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PlaybackState } from "../../../audio/Playback";
import PlaybackClock from "./PlaybackClock";

describe("PlaybackClock", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("stops following the time once it goes, while another view of the playback still shows it", () => {
        const playback = createTestPlayback({ currentState: PlaybackState.Playing });
        const setState = vi.spyOn(PlaybackClock.prototype, "setState");
        const gone = createRef<PlaybackClock>();
        const { unmount } = render(<PlaybackClock ref={gone} playback={playback} />);
        const goneView = gone.current;
        render(<PlaybackClock playback={playback} />);
        unmount();

        act(() => playback.clockInfo.liveData.update([5, 31]));

        expect(screen.getByRole("timer")).toHaveTextContent("00:05");
        expect(setState.mock.contexts).not.toContain(goneView);
    });
});
