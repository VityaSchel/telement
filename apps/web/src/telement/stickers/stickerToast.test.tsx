/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "test-utils-rtl";

import NonUrgentToastStore from "../../stores/NonUrgentToastStore";
import { showStickerToast, STICKER_TOAST_DURATION_MS } from "./stickerToast";

describe("showStickerToast", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("shows its text at the bottom of the window, and takes it away after three seconds", () => {
        vi.useFakeTimers();

        showStickerToast("Sticker added to favorites");

        const [Toast] = NonUrgentToastStore.instance.components as React.FC[];
        expect(render(<Toast />).container).toHaveTextContent("Sticker added to favorites");
        vi.advanceTimersByTime(STICKER_TOAST_DURATION_MS);
        expect(NonUrgentToastStore.instance.components).toEqual([]);
    });
});
