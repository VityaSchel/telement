/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React, { createRef } from "react";
import { act, render } from "test-utils-rtl";
import { createTestPlayback } from "test-utils/audio";
import { afterEach, describe, expect, it, vi } from "vitest";

import PlaybackWaveform from "./PlaybackWaveform";

describe("PlaybackWaveform", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("stops following the time and the waveform once it goes, while another view of the playback still shows it", () => {
        const playback = createTestPlayback();
        const setState = vi.spyOn(PlaybackWaveform.prototype, "setState");
        const gone = createRef<PlaybackWaveform>();
        const kept = createRef<PlaybackWaveform>();
        const { unmount } = render(<PlaybackWaveform ref={gone} playback={playback} />);
        const goneView = gone.current;
        render(<PlaybackWaveform ref={kept} playback={playback} />);
        unmount();

        act(() => {
            playback.clockInfo.liveData.update([5, 10]);
            playback.waveformData.update([0.5, 1]);
        });

        expect(kept.current!.state.progress).toBe(0.5);
        expect(setState.mock.contexts).not.toContain(goneView);
    });
});
