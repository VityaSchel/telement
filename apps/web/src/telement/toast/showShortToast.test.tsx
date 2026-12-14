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
import { showShortToast, SHORT_TOAST_DURATION_MS } from "./showShortToast";

describe("showShortToast", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.runAllTimers();
        vi.useRealTimers();
    });

    it("shows its text at the bottom of the window, and takes it away after three seconds", () => {
        showShortToast("Sticker added to favorites");

        const [Toast] = NonUrgentToastStore.instance.components as React.FC[];
        expect(render(<Toast />).container).toHaveTextContent("Sticker added to favorites");
        vi.advanceTimersByTime(SHORT_TOAST_DURATION_MS);
        expect(NonUrgentToastStore.instance.components).toEqual([]);
    });

    it("adds a toast each time without a key", () => {
        showShortToast("GIF saved");
        showShortToast("GIF saved");

        expect(NonUrgentToastStore.instance.components).toHaveLength(2);
    });

    it("keeps one toast for a key shown again, up for three seconds after the last", () => {
        showShortToast("Hold longer to record", { key: "hold-longer" });
        vi.advanceTimersByTime(2000);
        showShortToast("Hold longer to record", { key: "hold-longer" });
        showShortToast("Hold longer to record", { key: "hold-longer" });

        expect(NonUrgentToastStore.instance.components).toHaveLength(1);
        vi.advanceTimersByTime(SHORT_TOAST_DURATION_MS - 1);
        expect(NonUrgentToastStore.instance.components).toHaveLength(1);
        vi.advanceTimersByTime(1);
        expect(NonUrgentToastStore.instance.components).toEqual([]);

        showShortToast("Hold longer to record", { key: "hold-longer" });
        expect(NonUrgentToastStore.instance.components).toHaveLength(1);
    });
});
