/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type JSX } from "react";

import { Flex } from "../../../../core/utils/Flex";
import { RoomListItemMoreOptionsMenu, type RoomListItemViewModel } from "./RoomListItemMoreOptionsMenu";
import styles from "./RoomListItemView.module.css";

/**
 * Props for RoomListItemHoverMenu component
 */
export interface RoomListItemHoverMenuProps {
    /** The room item view model */
    vm: RoomListItemViewModel;
    /** Reports each menu opening and closing to the row, which keeps this mounted meanwhile */
    onMenuOpenChange?: (open: boolean) => void;
}

/**
 * The hover menu for room list items.
 * Displays the more options menu, which holds the notification settings too.
 */
export const RoomListItemHoverMenu: React.FC<RoomListItemHoverMenuProps> = ({ vm, onMenuOpenChange }): JSX.Element => {
    return (
        <Flex className={styles.hoverMenu} align="center" gap="var(--cpd-space-1x)">
            <RoomListItemMoreOptionsMenu vm={vm} onOpenChange={onMenuOpenChange} />
        </Flex>
    );
};
