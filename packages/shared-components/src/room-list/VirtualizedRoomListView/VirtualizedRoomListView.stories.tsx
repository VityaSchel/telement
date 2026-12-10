/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type JSX } from "react";
import { fn } from "storybook/test";

import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Room } from "./RoomListItemWrapper/RoomListItemView";
import { VirtualizedRoomListView, type RoomListViewState } from "./VirtualizedRoomListView";
import type { RoomListViewSnapshot, RoomListViewActions } from "../RoomListView";
import { useMockedViewModel } from "../../core/viewmodel";
import { withViewDocs } from "../../../.storybook/withViewDocs";
import type { FilterId } from "../RoomListPrimaryFilters";
import { renderAvatar, createGetRoomItemViewModel, mock10RoomsIds } from "../story-mocks";

type RoomListStoryProps = RoomListViewSnapshot &
    RoomListViewActions & { renderAvatar: (room: Room) => React.ReactElement };

// Wrapper component that creates a mocked ViewModel
const RoomListWrapperImpl = ({
    onToggleFilter,
    createChatRoom,
    createRoom,
    getRoomItemViewModel,
    updateVisibleRooms,
    updateVisibleFold,
    scrollToUnreadActivity,
    setScrollToIndex,
    renderAvatar: renderAvatarProp,
    ...rest
}: RoomListStoryProps): JSX.Element => {
    const vm = useMockedViewModel(rest, {
        onToggleFilter,
        createChatRoom,
        createRoom,
        getRoomItemViewModel,
        updateVisibleRooms,
        updateVisibleFold,
        scrollToUnreadActivity,
        setScrollToIndex,
    });

    return (
        <div style={{ height: "400px", border: "1px solid #ccc" }}>
            <VirtualizedRoomListView vm={vm} renderAvatar={renderAvatarProp} />
        </div>
    );
};
const RoomListWrapper = withViewDocs(RoomListWrapperImpl, VirtualizedRoomListView);

const mockFilterIds: FilterId[] = ["unread", "people"];

const defaultRoomListState: RoomListViewState = {
    activeRoomIndex: 0,
    spaceId: "!space:server",
    filterKeys: undefined,
};

const meta = {
    title: "Room List/VirtualizedRoomListView",
    component: RoomListWrapper,
    tags: ["autodocs"],
    args: {
        isLoadingRooms: false,
        isRoomListEmpty: false,
        filterIds: mockFilterIds,
        activeFilterId: undefined,
        roomIds: mock10RoomsIds,
        roomListState: defaultRoomListState,
        canCreateRoom: true,
        canStartChat: true,
        onToggleFilter: fn(),
        createChatRoom: fn(),
        createRoom: fn(),
        getRoomItemViewModel: createGetRoomItemViewModel(mock10RoomsIds),
        updateVisibleRooms: fn(),
        updateVisibleFold: fn(),
        renderAvatar,
        scrollToUnreadActivity: fn(),
        setScrollToIndex: fn(),
    },
    parameters: {
        design: {
            type: "figma",
            url: "https://www.figma.com/design/vlmt46QDdE4dgXDiyBJXqp/ER-33-Left-Panel-2025?node-id=98-1979&t=vafb4zoYMNLRuAbh-4",
        },
    },
    decorators: [
        (Story) => (
            <div style={{ width: "300px" }}>
                <Story />
            </div>
        ),
    ],
} satisfies Meta<typeof RoomListWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
