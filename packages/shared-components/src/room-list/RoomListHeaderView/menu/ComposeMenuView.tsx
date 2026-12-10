/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { useState, type JSX } from "react";
import { IconButton, Menu, MenuItem } from "@vector-im/compound-web";
import VideoCallIcon from "@vector-im/compound-design-tokens/assets/web/icons/video-call";
import ChatIcon from "@vector-im/compound-design-tokens/assets/web/icons/chat";
import RoomIcon from "@vector-im/compound-design-tokens/assets/web/icons/room";
import ComposeIcon from "@vector-im/compound-design-tokens/assets/web/icons/compose";

import { type RoomListHeaderViewModel } from "../RoomListHeaderView";
import { useI18n } from "../../../core/i18n/i18nContext";
import { useViewModel } from "../../../core/viewmodel";

interface ComposeMenuViewProps {
    /**
     * The view model for the room list header
     */
    vm: RoomListHeaderViewModel;
}

/**
 * A menu component that provides options for creating new conversations.
 * Displays a dropdown menu with options to start a chat, create a room, or create a video room.
 *
 * @example
 * ```tsx
 * <ComposeMenuView vm={roomListHeaderViewModel} />
 * ```
 */
export function ComposeMenuView({ vm }: ComposeMenuViewProps): JSX.Element {
    const { translate: _t } = useI18n();
    const [open, setOpen] = useState(false);
    const { canStartChat, canCreateRoom, canCreateVideoRoom } = useViewModel(vm);

    // A 36px control with a 24px icon, like the room header's
    const button = (
        <IconButton
            size="var(--tl-control-size)"
            style={{ padding: "var(--cpd-space-1-5x)" }}
            tooltip={_t("action|new_conversation")}
        >
            <ComposeIcon color="var(--cpd-color-icon-secondary)" aria-hidden />
        </IconButton>
    );

    return (
        <Menu
            open={open}
            onOpenChange={setOpen}
            showTitle={false}
            title={_t("action|open_menu")}
            // The button ends the room list's header, so the menu ends with it and stays over the list
            align="end"
            trigger={button}
        >
            {canStartChat && (
                <MenuItem Icon={ChatIcon} label={_t("action|start_chat")} onSelect={vm.createChatRoom} hideChevron />
            )}
            {canCreateRoom && (
                <MenuItem Icon={RoomIcon} label={_t("action|new_room")} onSelect={vm.createRoom} hideChevron />
            )}
            {canCreateVideoRoom && (
                <MenuItem
                    Icon={VideoCallIcon}
                    label={_t("action|new_video_room")}
                    onSelect={vm.createVideoRoom}
                    hideChevron
                />
            )}
        </Menu>
    );
}
