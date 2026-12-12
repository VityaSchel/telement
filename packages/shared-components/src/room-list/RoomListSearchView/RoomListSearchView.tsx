/*
 * Copyright 2025 New Vector Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type JSX, type KeyboardEvent, type MouseEventHandler, useEffect, useRef } from "react";
import { IconButton } from "@vector-im/compound-web";
import ExploreIcon from "@vector-im/compound-design-tokens/assets/web/icons/explore";
import DialPadIcon from "@vector-im/compound-design-tokens/assets/web/icons/dial-pad";

import styles from "./RoomListSearchView.module.css";
import { type ViewModel, useViewModel } from "../../core/viewmodel";
import { Flex } from "../../core/utils/Flex";
import { useI18n } from "../../core/i18n/i18nContext";
import { SearchFieldView } from "../../telement/core/SearchFieldView";

export interface RoomListSearchViewSnapshot {
    /**
     * Whether to display the explore button.
     */
    displayExploreButton: boolean;
    /**
     * Whether to display the dial pad button.
     */
    displayDialButton: boolean;
    /**
     * The keyboard shortcut text to display for the search action.
     * For example: "⇧⌘F" on macOS or "Ctrl+Shift+F" on other platforms.
     */
    searchShortcut: string;
    /**
     * Telement: what the search field holds.
     */
    query: string;
    /**
     * Telement: whether the search results show in place of the chat list.
     */
    searchOpen: boolean;
    /**
     * Telement: the id of the results' list, which the field controls.
     */
    resultsId: string;
    /**
     * Telement: the id of the result the arrow keys reached, which Enter opens.
     */
    activeResultId?: string;
    /**
     * Telement: goes up each time something, such as ⇧⌘F, asks for the field's focus.
     */
    focusRequest: number;
}

export interface RoomListSearchViewActions {
    /**
     * Telement: the user typed in the search field, or cleared it.
     */
    onQueryChange: (query: string) => void;
    /**
     * Telement: the user clicked the search field, which shows the results in place of the chat list. Focus alone, as
     * from landmark navigation, doesn't, so that the chat list stays where the keyboard expects it.
     */
    onSearchOpen: () => void;
    /**
     * Telement: the search field lost the focus; an empty search then closes.
     */
    onSearchBlur: () => void;
    /**
     * Telement: a key in the search field: the arrow keys move through the results, Enter opens one, Escape clears the
     * field, then closes the search. Returns whether it used the key.
     */
    onSearchKey: (key: string) => boolean;
    /**
     * Handles the click event on the dial pad button.
     */
    onDialPadClick: MouseEventHandler<HTMLButtonElement>;
    /**
     * Handles the click event on the explore button.
     */
    onExploreClick: MouseEventHandler<HTMLButtonElement>;
}

/**
 * The view model for the room list search component.
 */
export type RoomListSearchViewModel = ViewModel<RoomListSearchViewSnapshot, RoomListSearchViewActions>;

interface RoomListSearchViewProps {
    /**
     * The view model for the room list search component.
     */
    vm: RoomListSearchViewModel;
}

/**
 * A search component to be displayed at the top of the room list.
 * The component provides search functionality, optional dial pad access, and optional room exploration.
 * Telement: the search is a real field, whose results ({@link ChatListSearchView}) take the chat list's place.
 *
 * @example
 * ```tsx
 * <RoomListSearchView vm={roomListSearchViewModel} />
 * ```
 */
export function RoomListSearchView({ vm }: Readonly<RoomListSearchViewProps>): JSX.Element {
    const { translate: _t } = useI18n();
    const {
        displayExploreButton,
        displayDialButton,
        searchShortcut,
        query,
        searchOpen,
        resultsId,
        activeResultId,
        focusRequest,
    } = useViewModel(vm);
    const field = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (focusRequest) field.current?.focus();
    }, [focusRequest]);

    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
        const closing = event.key === "Escape" && query === "";
        if (vm.onSearchKey(event.key)) {
            event.preventDefault();
            event.stopPropagation();
            // Escape in an empty field closes the search, which leaves the field too
            if (closing) event.currentTarget.blur();
        }
    };

    return (
        <Flex
            data-testid="room-list-search"
            className={styles.view}
            role="search"
            gap="var(--cpd-space-2x)"
            align="center"
        >
            {/* Telement: Telegram's search field, whose results take the chat list's place while it is in use */}
            <SearchFieldView
                id="room-list-search-field"
                ref={field}
                className={styles.search}
                value={query}
                onChange={vm.onQueryChange}
                onClick={vm.onSearchOpen}
                onBlur={vm.onSearchBlur}
                onKeyDown={onKeyDown}
                placeholder={_t("telement|room_list|search_with_shortcut", { shortcut: searchShortcut })}
                role="combobox"
                aria-expanded={searchOpen}
                aria-controls={searchOpen ? resultsId : undefined}
                aria-activedescendant={searchOpen ? activeResultId : undefined}
                aria-autocomplete="list"
            />
            {/* Plain 36px icon buttons with 24px icons, transparent until hovered like the room list header's */}
            {displayDialButton && (
                <IconButton
                    size="var(--tl-control-size)"
                    style={{ padding: "var(--cpd-space-1-5x)" }}
                    aria-label={_t("left_panel|open_dial_pad")}
                    onClick={vm.onDialPadClick}
                >
                    <DialPadIcon />
                </IconButton>
            )}
            {displayExploreButton && (
                <IconButton
                    size="var(--tl-control-size)"
                    style={{ padding: "var(--cpd-space-1-5x)" }}
                    aria-label={_t("action|explore_rooms")}
                    onClick={vm.onExploreClick}
                >
                    <ExploreIcon />
                </IconButton>
            )}
        </Flex>
    );
}
