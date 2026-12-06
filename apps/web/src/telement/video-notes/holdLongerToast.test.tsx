/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "test-utils-rtl";

import NonUrgentToastStore from "../../stores/NonUrgentToastStore";
import { STICKER_TOAST_DURATION_MS } from "../stickers/stickerToast";
import { showHoldLongerToast } from "./holdLongerToast";

describe("showHoldLongerToast", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.runAllTimers();
        vi.useRealTimers();
    });

    it("says to hold longer at the bottom of the window, and takes it away after three seconds", () => {
        showHoldLongerToast();

        const [Toast] = NonUrgentToastStore.instance.components as React.FC[];
        expect(render(<Toast />).container).toHaveTextContent("Hold longer to record");
        vi.advanceTimersByTime(STICKER_TOAST_DURATION_MS);
        expect(NonUrgentToastStore.instance.components).toEqual([]);
    });

    it("keeps one toast for quick presses, up for three seconds after the last", () => {
        showHoldLongerToast();
        vi.advanceTimersByTime(2000);
        showHoldLongerToast();
        showHoldLongerToast();

        expect(NonUrgentToastStore.instance.components).toHaveLength(1);
        vi.advanceTimersByTime(STICKER_TOAST_DURATION_MS - 1);
        expect(NonUrgentToastStore.instance.components).toHaveLength(1);
        vi.advanceTimersByTime(1);
        expect(NonUrgentToastStore.instance.components).toEqual([]);

        showHoldLongerToast();
        expect(NonUrgentToastStore.instance.components).toHaveLength(1);
    });
});
