/*
 * Copyright 2025 New Vector Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import { type MouseEvent } from "react";
import {
    BaseViewModel,
    type RoomListSearchViewSnapshot,
    type RoomListSearchViewModel as RoomListSearchViewModelInterface,
} from "@element-hq/web-shared-components";

import { IS_MAC, Key } from "../../Keyboard";
import { _t } from "../../languageHandler";
import { ALTERNATE_KEY_NAME } from "../../accessibility/KeyboardShortcuts";
import { shouldShowComponent } from "../../customisations/helpers/UIComponents";
import { UIComponent } from "../../settings/UIFeature";
import { MetaSpace } from "../../stores/spaces";
import { Action } from "../../dispatcher/actions";
import defaultDispatcher from "../../dispatcher/dispatcher";
import { type ChatListSearchViewModel } from "./ChatListSearchViewModel";
import type LegacyCallHandler from "../../LegacyCallHandler";
import { LegacyCallHandlerEvent } from "../../LegacyCallHandler";

export interface Props {
    /**
     * Current active space
     * The explore button is only displayed in the Home meta space
     */
    activeSpace: string;

    /**
     * Reference to the LegacyCallHandler instance
     */
    legacyCallHandler: LegacyCallHandler;

    /**
     * Telement: the search the field drives, whose results take the chat list's place.
     */
    search: ChatListSearchViewModel;
}

/** Telement: the id of the search results' list, which the field controls. */
export const CHAT_LIST_SEARCH_RESULTS_ID = "chat-list-search-results";

/** Telement: what the field shows of the search. */
function searchFields(search: ChatListSearchViewModel): Partial<RoomListSearchViewSnapshot> {
    const { text, open, activeId, focusRequest } = search.getSnapshot();
    return {
        query: text,
        searchOpen: open,
        resultsId: CHAT_LIST_SEARCH_RESULTS_ID,
        activeResultId: activeId,
        focusRequest,
    };
}

/**
 * ViewModel for the room list search component.
 * Manages the state and actions for the search bar, dial pad, and explore buttons.
 */
export class RoomListSearchViewModel
    extends BaseViewModel<RoomListSearchViewSnapshot, Props>
    implements RoomListSearchViewModelInterface
{
    private displayDialButton = false;
    private stopFollowingSearch?: () => void;

    /**
     * Computes the snapshot based on the current props and PSTN support state.
     */
    private static readonly computeSnapshot = (
        activeSpace: string,
        supportsPstn: boolean,
        search: ChatListSearchViewModel,
    ): RoomListSearchViewSnapshot => {
        const displayExploreButton = activeSpace === MetaSpace.Home && shouldShowComponent(UIComponent.ExploreRooms);
        // Telement: ⇧⌘F, which focuses the field, written as each platform writes shortcuts
        const searchShortcut = IS_MAC
            ? "⇧⌘F"
            : `${_t(ALTERNATE_KEY_NAME[Key.CONTROL])}+${_t(ALTERNATE_KEY_NAME[Key.SHIFT])}+F`;
        return {
            displayExploreButton,
            displayDialButton: supportsPstn,
            searchShortcut,
            query: "",
            searchOpen: false,
            resultsId: CHAT_LIST_SEARCH_RESULTS_ID,
            focusRequest: 0,
            ...searchFields(search),
        };
    };

    public constructor(props: Props) {
        const supportsPstn = props.legacyCallHandler.getSupportsPstnProtocol();
        super(props, RoomListSearchViewModel.computeSnapshot(props.activeSpace, supportsPstn, props.search));
        this.displayDialButton = supportsPstn;

        // Telement: the field follows the search it drives
        this.followSearch();
        this.disposables.track(() => this.stopFollowingSearch?.());

        // Listen for changes in PSTN protocol support
        this.disposables.trackListener(
            props.legacyCallHandler,
            LegacyCallHandlerEvent.ProtocolSupport,
            this.onProtocolSupportChange,
        );
    }

    /**
     * Handles changes in protocol support (PSTN).
     */
    private readonly onProtocolSupportChange = (): void => {
        const supportsPstn = this.props.legacyCallHandler.getSupportsPstnProtocol();
        this.displayDialButton = supportsPstn;
        this.snapshot.set(
            RoomListSearchViewModel.computeSnapshot(this.props.activeSpace, supportsPstn, this.props.search),
        );
    };

    /** Telement: the field's text changed. */
    public onQueryChange = (query: string): void => {
        this.props.search.setQuery(query);
    };

    /** Telement: the field was clicked, which shows the results. */
    public onSearchOpen = (): void => {
        this.props.search.openResults();
    };

    /** Telement: the field lost the focus. */
    public onSearchBlur = (): void => {
        this.props.search.onBlur();
    };

    /** Telement: a key in the field, see {@link ChatListSearchViewModel.onKey}. */
    public onSearchKey = (key: string): boolean => this.props.search.onKey(key);

    /**
     * Handles the dial pad button click event.
     * Opens the dial pad dialog.
     */
    public onDialPadClick = (): void => {
        defaultDispatcher.fire(Action.OpenDialPad);
    };

    /**
     * Handles the explore button click event.
     * Opens the room directory.
     */
    public onExploreClick = (ev: MouseEvent<HTMLButtonElement>): void => {
        defaultDispatcher.fire(Action.ViewRoomDirectory);
    };

    /**
     * Telement: drives another search, as when React's development mode remounts the panel, which makes the search
     * anew.
     */
    public setSearch(search: ChatListSearchViewModel): void {
        if (search === this.props.search) return;
        this.props.search = search;
        this.followSearch();
    }

    private followSearch(): void {
        const search = this.props.search;
        this.stopFollowingSearch?.();
        this.stopFollowingSearch = search.subscribe(() => this.snapshot.merge(searchFields(search)));
        this.snapshot.merge(searchFields(search));
    }

    /**
     * Sets the active space and updates the snapshot accordingly.
     * @param activeSpace - The new active space ID.
     */
    public setActiveSpace(activeSpace: string): void {
        if (activeSpace === this.props.activeSpace) return;

        this.props.activeSpace = activeSpace;
        this.snapshot.set(
            RoomListSearchViewModel.computeSnapshot(activeSpace, this.displayDialButton, this.props.search),
        );
    }
}
