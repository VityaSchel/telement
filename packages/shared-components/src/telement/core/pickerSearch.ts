/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type KeyboardEvent, useCallback, useLayoutEffect, useRef } from "react";

/**
 * Whether a key pressed outside a picker's search field belongs in it: a character typed without Ctrl, Alt or Meta, or
 * Backspace while there is a query to shorten. Space is left to the focused tab or item, which it activates.
 */
export function isSearchKey(event: KeyboardEvent, query: string): boolean {
    if (event.ctrlKey || event.altKey || event.metaKey || event.nativeEvent.isComposing) return false;
    if (event.key === "Backspace") return query !== "";
    return [...event.key].length === 1 && event.key.trim() !== "";
}

/**
 * The search field's `releaseFocus` for a picker: cleared with the pointer, the field hands the focus to `focusTarget`,
 * where the picker's keys still work, once the emptied query has rendered, as that may enable the target.
 *
 * @param query - The picker's query.
 * @param focusTarget - Focuses what takes the focus, such as the picker's tabs; a stable callback.
 */
export function useReleaseSearchFocus(query: string, focusTarget: () => void): () => void {
    const leavingSearch = useRef(false);
    const releaseSearchFocus = useCallback((): void => {
        if (query === "") focusTarget();
        else leavingSearch.current = true;
    }, [query, focusTarget]);
    useLayoutEffect(() => {
        if (leavingSearch.current) focusTarget();
        leavingSearch.current = false;
    }, [query, focusTarget]);
    return releaseSearchFocus;
}
