/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type Dispatch, type KeyboardEvent, type RefObject, useCallback, useMemo } from "react";

import {
    type IAction as RovingAction,
    type IState as RovingState,
    type RovingGridIndexProviderProps,
    RovingStateActionType,
} from "../../core/roving";
import { isSearchKey } from "./pickerSearch";

/** The row an item's button is in: its cell's parent. */
const rowOf = (node?: Element): Element | undefined => node?.parentElement?.parentElement ?? undefined;

interface PickerGridOptions {
    searchRef: RefObject<HTMLInputElement | null>;
    query: string;
    /** Whether the item the arrows move shows as marked, which they do once one is. */
    showHighlight: boolean;
    setShowHighlight: (show: boolean) => void;
    scrollElement: HTMLElement | null;
    /** What Enter in the search field does while no item is marked, if anything. */
    onSubmit?: () => void;
}

interface PickerGrid {
    /** The props of the picker's `RovingGridIndexProvider`. */
    gridProps: Pick<RovingGridIndexProviderProps, "handleInputFields" | "moveFocus" | "onGridNavigation" | "onKeyDown">;
    /** The search field's key handler, given the provider's `onKeyDownHandler`. */
    onSearchKeyDown: (event: KeyboardEvent, onKeyDownHandler: (event: KeyboardEvent) => void) => void;
}

/**
 * The keys of a picker in the composer's drawer, with a strip of tabs, a search field and a grid of items, as the emoji
 * picker's: typing anywhere goes to the search, Down from the strip enters the grid and Up goes to the search, the
 * arrows move the marked item while the search keeps the focus, and Enter there sends the marked item.
 */
export function usePickerGrid({
    searchRef,
    query,
    showHighlight,
    setShowHighlight,
    scrollElement,
    onSubmit,
}: PickerGridOptions): PickerGrid {
    const onKeyDown = useCallback(
        (event: KeyboardEvent, state: RovingState, dispatch: Dispatch<RovingAction>): void => {
            const search = searchRef.current;
            if (search && event.target !== search && isSearchKey(event, query)) {
                search.focus();
                search.setSelectionRange(search.value.length, search.value.length);
                return;
            }

            // Down from the strip goes to the grid, up to the search field below it, as Tab can't reach it in a menu
            const tab = event.target instanceof HTMLElement ? event.target.closest("[role=tab]") : null;
            if (tab && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
                if (event.key === "ArrowUp") search?.focus();
                else if (state.nodes.length > 0) {
                    setShowHighlight(true);
                    (state.activeNode ?? state.nodes[0]).focus();
                }
                event.preventDefault();
                event.stopPropagation();
                return;
            }

            // The first arrow from the search field marks the first item rather than moving past it
            if (state.activeNode && ["ArrowDown", "ArrowRight", "ArrowLeft", "ArrowUp"].includes(event.key)) {
                if (!showHighlight) {
                    setShowHighlight(true);
                    if (state.nodes.length > 0) {
                        dispatch({ type: RovingStateActionType.SetFocus, payload: { node: state.nodes[0] } });
                    }
                    event.preventDefault();
                    event.stopPropagation();
                }
            }
        },
        [searchRef, query, showHighlight, setShowHighlight],
    );

    // While typing in the search, the arrows move the marked item without taking the focus from the field
    const moveFocus = useCallback((): boolean => document.activeElement !== searchRef.current, [searchRef]);

    const onGridNavigation = useCallback((_event: KeyboardEvent, focusNode: HTMLElement, state: RovingState): void => {
        if (rowOf(state.activeNode) !== rowOf(focusNode)) {
            focusNode.scrollIntoView({ behavior: "auto", block: "center", inline: "center" });
        }
    }, []);

    const onSearchKeyDown = useCallback(
        (event: KeyboardEvent, onKeyDownHandler: (event: KeyboardEvent) => void): void => {
            if (event.key !== "Enter") {
                onKeyDownHandler(event);
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            const marked = showHighlight
                ? scrollElement?.querySelector<HTMLElement>('[role="gridcell"] [tabindex="0"]')
                : null;
            if (marked) marked.click();
            else onSubmit?.();
        },
        [scrollElement, showHighlight, onSubmit],
    );

    const gridProps = useMemo(
        () => ({ handleInputFields: true, moveFocus, onGridNavigation, onKeyDown }),
        [moveFocus, onGridNavigation, onKeyDown],
    );
    return { gridProps, onSearchKeyDown };
}
