/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, {
    type JSX,
    memo,
    useCallback,
    useEffect,
    useId,
    useRef,
    useState,
    type ReactNode,
    type Ref,
} from "react";
import classNames from "classnames";
import { useMergeRefs } from "react-merge-refs";

import { Flex } from "../../../../core/utils/Flex";
import { type NotificationDecorationData } from "./NotificationDecoration";
import { RoomListItemContextMenu } from "./RoomListItemContextMenu";
import { RoomListItemContent } from "./RoomListItemContent";
import { type RoomNotifState } from "./RoomNotifs";
import styles from "./RoomListItemView.module.css";
import { useViewModel, type ViewModel } from "../../../../core/viewmodel";
import { type UserStatus } from "../../../../core/userStatus";
import { _t } from "../../../../core/i18n/i18n";
import { useOpenOnPress } from "../../../../telement/core/useOpenOnPress";

/**
 * Opaque type representing a Room object from the parent application
 */
export type Room = unknown;

/**
 * Generate an accessible label for a room based on its notification state.
 */
function getA11yLabel(roomName: string, notification: NotificationDecorationData): string {
    if (notification.isUnsentMessage) {
        return _t("room_list|a11y|unsent_message", { roomName });
    } else if (notification.invited) {
        return _t("room_list|a11y|invitation", { roomName });
    } else if (notification.isMention && notification.count) {
        return _t("room_list|a11y|mention", { roomName, count: notification.count });
    } else if (notification.hasUnreadCount && notification.count) {
        return _t("room_list|a11y|unread", { roomName, count: notification.count });
    } else if (notification.callType === "voice") {
        return _t("room_list|a11y|voice_call", { roomName });
    } else if (notification.callType === "video") {
        return _t("room_list|a11y|video_call", { roomName });
    } else {
        return _t("room_list|a11y|default", { roomName });
    }
}

/**
 * The state of the user's own last message in a room: being sent, sent, or read by another member.
 */
export type RoomListItemLastMessageState = "sending" | "sent" | "read";

/**
 * Snapshot for a room list item.
 * Contains all the data needed to render a room in the list.
 */
export interface RoomListItemViewSnapshot {
    /** Unique identifier for the room (used for list keying) */
    id: string;
    /** The opaque Room object from the client (e.g., matrix-js-sdk Room) */
    room: Room;
    /** The name of the room */
    name: string;
    /** Optional message preview text, without its sender */
    messagePreview?: string;
    /** Who sent the previewed message, shown before it in group rooms: their name, or "You" for the user's own */
    messagePreviewSender?: string;
    /** Who is typing in the room, shown instead of the message preview */
    typing?: string;
    /** The draft the user left in the room, as one line of plain text, shown instead of the message preview */
    draft?: string;
    /** The check before the time when the room's last message is the user's own */
    lastMessageState?: RoomListItemLastMessageState;
    /**
     * When the room was last active, at the end of its name: a time today, a weekday within a week, a date before
     */
    timestamp?: string;
    /** The full date and time of {@link timestamp} */
    timestampFull?: string;
    /** {@link timestamp} as an ISO 8601 date and time */
    timestampIso?: string;
    /** The MSC4426 user status of the other user in a DM room, if any */
    userStatus?: UserStatus;
    /** Notification decoration data */
    notification: NotificationDecorationData;
    /** Whether the more options menu should be shown */
    showMoreOptionsMenu: boolean;
    /** Whether the room menus should show the Notifications submenu */
    showNotificationMenu: boolean;
    /** Whether the room is a favourite room */
    isFavourite: boolean;
    /** Whether the room is a low priority room */
    isLowPriority: boolean;
    /** Can invite other users in the room */
    canInvite: boolean;
    /** Can copy the room link */
    canCopyRoomLink: boolean;
    /** Can mark the room as read */
    canMarkAsRead: boolean;
    /** Can mark the room as unread */
    canMarkAsUnread: boolean;
    /** The room's notification state */
    roomNotifState: RoomNotifState;
    /**
     * Whether the room can be marked as favourite or low priority, which a room with a pending
     * invitation can't.
     */
    canChangeSection: boolean;
}

/**
 * Actions interface for room list item operations.
 * Implemented by the room item view model.
 */
export interface RoomListItemViewActions {
    /** Called when the room should be opened */
    onOpenRoom: () => void;
    /** Called when the room should be marked as read */
    onMarkAsRead: () => void;
    /** Called when the room should be marked as unread */
    onMarkAsUnread: () => void;
    /** Called when the room's favorite status should be toggled */
    onToggleFavorite: () => void;
    /** Called when the room's low priority status should be toggled */
    onToggleLowPriority: () => void;
    /** Called when inviting users to the room */
    onInvite: () => void;
    /** Called when copying the room link */
    onCopyRoomLink: () => void;
    /** Called when leaving the room */
    onLeaveRoom: () => void;
    /** Called when setting the room notification state */
    onSetRoomNotifState: (state: RoomNotifState) => void;
}

/**
 * The view model type for a room list item
 */
export type RoomListItemViewModel = ViewModel<RoomListItemViewSnapshot, RoomListItemViewActions>;

/**
 * Props for RoomListItemView component
 */
export interface RoomListItemViewProps extends Omit<React.HTMLAttributes<HTMLButtonElement>, "onFocus"> {
    /** The room item view model */
    vm: RoomListItemViewModel;
    /** Whether the room is selected */
    isSelected: boolean;
    /** Whether the room should be focused */
    isFocused: boolean;
    /** Callback when item receives focus */
    onFocus: (roomId: string, e: React.FocusEvent) => void;
    /** Function to render the room avatar */
    renderAvatar: (room: Room) => ReactNode;
    ref?: Ref<Element>;
}

/**
 * A presentational room list item component.
 * Displays room name, avatar, message preview, and notifications.
 */
export const RoomListItemView = memo(function RoomListItemView({
    vm,
    isSelected,
    isFocused,
    onFocus,
    renderAvatar,
    ref,
    ...props
}: RoomListItemViewProps): JSX.Element {
    const internalRef = useRef<HTMLButtonElement>(null);
    const mergedRef = useMergeRefs([ref, internalRef]);
    const item = useViewModel(vm);
    // The room opens as the mouse button goes down, as a chat does in Telegram
    const openOnPress = useOpenOnPress(vm.onOpenRoom);

    // Reveal the hover menu when the row or one of its buttons receives keyboard focus. Keep it
    // visible while focus moves within the row or its menus so the buttons stay reachable by Tab
    // and can receive focus again when a menu closes.
    const [keyboardActive, setKeyboardActive] = useState(false);

    // The hover menu is mounted on demand rather than rendered for every row and hidden with CSS,
    // because its icon buttons carry label tooltips, and a mounted tooltip costs a subtree, a portal
    // and a Floating-UI context each.
    const [pointerOver, setPointerOver] = useState(false);
    // Counted rather than held as a boolean: both menus report into it, and a boolean would take
    // either one's close as meaning neither is open.
    const [openMenus, setOpenMenus] = useState(0);
    const onMenuOpenChange = useCallback(
        (open: boolean) => setOpenMenus((count) => Math.max(0, count + (open ? 1 : -1))),
        [],
    );

    useEffect(() => {
        if (isFocused) {
            internalRef.current?.focus({ preventScroll: true });
        }
    }, [isFocused]);

    const onMouseMove = (): void => setPointerOver(true);
    const onMouseLeave = (): void => setPointerOver(false);

    const onItemFocus = (e: React.FocusEvent<HTMLButtonElement>): void => {
        onFocus(item.id, e);
        // Tab can reach a menu button from a mouse-focused row. Focus events from the
        // portaled menu also bubble here, so check that the focus target is in the row.
        if (e.currentTarget.contains(e.target) && e.target.matches(":focus-visible")) {
            setKeyboardActive(true);
        }
    };

    const onItemBlur = (e: React.FocusEvent<HTMLButtonElement>): void => {
        // Keep it revealed while focus is on a child menu button, and while one of the menus is open
        // (focus is then in the portaled popover, outside the row). The latter means that when the
        // menu closes with Escape, the trigger is still revealed, so the popover's own focus
        // restoration lands on it instead of dropping to <body>. Clear once focus leaves for good.
        if (!e.currentTarget.contains(e.relatedTarget) && !e.currentTarget.querySelector('[data-state="open"]')) {
            setKeyboardActive(false);
        }
    };

    // Generate a11y label from notification state and room name
    const a11yLabel = getA11yLabel(item.name, item.notification);
    // The pin is hidden from assistive technologies, so a pinned room says it is pinned in its description
    const pinnedDescriptionId = useId();

    return (
        <RoomListItemContextMenu vm={vm}>
            <Flex
                as="button"
                ref={mergedRef}
                className={classNames(styles.roomListItem, "mx_RoomListItemView", {
                    [styles.keyboardActive]: keyboardActive,
                    [styles.selected]: isSelected,
                    mx_RoomListItemView_selected: isSelected,
                })}
                gap="var(--cpd-space-3x)"
                align="stretch"
                type="button"
                aria-label={a11yLabel}
                aria-describedby={item.isFavourite ? pinnedDescriptionId : undefined}
                onPointerDown={openOnPress.onPointerDown}
                onClick={openOnPress.onClick}
                onFocus={onItemFocus}
                onBlur={onItemBlur}
                // `mousemove` rather than `mouseenter`, which a list scrolling under a stationary
                // cursor fires for every row it passes.
                onMouseMove={onMouseMove}
                onMouseLeave={onMouseLeave}
                tabIndex={isFocused ? 0 : -1}
                aria-selected={props.role === "option" ? isSelected : undefined}
                {...props}
            >
                <RoomListItemContent
                    vm={vm}
                    renderAvatar={renderAvatar}
                    isSelected={isSelected}
                    showHoverMenu={pointerOver || keyboardActive || openMenus > 0}
                    onMenuOpenChange={onMenuOpenChange}
                />
                {item.isFavourite && (
                    <span id={pinnedDescriptionId} hidden>
                        {_t("telement|room_list|a11y|pinned")}
                    </span>
                )}
            </Flex>
        </RoomListItemContextMenu>
    );
});
