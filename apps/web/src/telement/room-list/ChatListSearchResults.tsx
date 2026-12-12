/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode, useCallback } from "react";
import { type ChatListSearchItem, ChatListSearchView } from "@element-hq/web-shared-components";

import RoomAvatar from "../../components/views/avatars/RoomAvatar";
import BaseAvatar from "../../components/views/avatars/BaseAvatar";
import { mediaFromMxc } from "../../customisations/Media";
import { type ChatListSearchViewModel } from "../../viewmodels/room-list/ChatListSearchViewModel";
import { CHAT_LIST_SEARCH_RESULTS_ID } from "../../viewmodels/room-list/RoomListSearchViewModel";

interface ChatListSearchResultsProps {
    vm: ChatListSearchViewModel;
}

/**
 * The chat list's search results, which take the chat list's place while its search is in use, with the avatars of
 * the chats, people and public rooms they show.
 */
export function ChatListSearchResults({ vm }: Readonly<ChatListSearchResultsProps>): JSX.Element {
    const renderAvatar = useCallback(
        (item: ChatListSearchItem, size: string): ReactNode => {
            const avatar = vm.avatarOf(item.id);
            if (!avatar) return null;
            if (avatar.kind === "room") return <RoomAvatar room={avatar.room} size={size} />;
            const url = avatar.avatarUrl
                ? mediaFromMxc(avatar.avatarUrl).getSquareThumbnailHttp(parseInt(size, 10))
                : undefined;
            const id = avatar.kind === "user" ? avatar.userId : avatar.roomId;
            return <BaseAvatar name={avatar.name} idName={id} url={url} size={size} />;
        },
        [vm],
    );
    return <ChatListSearchView vm={vm} renderAvatar={renderAvatar} id={CHAT_LIST_SEARCH_RESULTS_ID} />;
}
