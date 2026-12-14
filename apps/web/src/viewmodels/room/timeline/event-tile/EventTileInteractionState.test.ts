/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import { describe, it, expect } from "vitest";

import {
    eventTileActionBarFocusChange,
    eventTileBlurWithin,
    eventTileCloseContextMenu,
    eventTileFocusWithin,
    eventTileOpenContextMenu,
    initialEventTileInteractionState,
    type EventTileInteractionState,
} from "./EventTileInteractionState";

function makeState(overrides: Partial<EventTileInteractionState> = {}): EventTileInteractionState {
    return {
        ...initialEventTileInteractionState,
        ...overrides,
    };
}

describe("EventTileInteractionState", () => {
    it("tracks focus-within state and keyboard action bar visibility", () => {
        const focused = eventTileFocusWithin(makeState(), true);
        const blurred = eventTileBlurWithin(focused);

        expect(focused.focusWithin).toBe(true);
        expect(focused.showActionBarFromFocus).toBe(true);
        expect(blurred.focusWithin).toBe(false);
        expect(blurred.showActionBarFromFocus).toBe(false);
    });

    it("tracks action bar focus", () => {
        const focused = eventTileActionBarFocusChange(makeState(), true);
        const blurred = eventTileActionBarFocusChange(focused, false);

        expect(focused.actionBarFocused).toBe(true);
        expect(blurred.actionBarFocused).toBe(false);
    });

    it("opens and closes the context menu", () => {
        const menu = {
            position: {
                left: 1,
                top: 2,
                bottom: 3,
            },
            link: "https://example.org/",
        };
        const opened = eventTileOpenContextMenu(makeState(), menu);
        const closed = eventTileCloseContextMenu(opened);

        expect(opened.contextMenu).toEqual(menu);
        expect(opened.actionBarFocused).toBe(true);
        expect(closed.contextMenu).toBeUndefined();
        expect(closed.actionBarFocused).toBe(false);
    });
});
