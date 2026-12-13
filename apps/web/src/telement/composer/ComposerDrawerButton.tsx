/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useState } from "react";
import classNames from "classnames";
import FocusLock from "react-focus-lock";
import { ReactionIcon } from "@vector-im/compound-design-tokens/assets/web/icons";
import { useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import { _t } from "../../languageHandler";
import ContextMenu, { aboveLeftOf, type MenuProps, useContextMenu } from "../../components/structures/ContextMenu";
import { type ButtonEvent } from "../../components/views/elements/AccessibleButton";
import { CollapsibleButton } from "../../components/views/rooms/CollapsibleButton";
import { useSettingValue } from "../../hooks/useSettings";
import { TimelineRenderingType } from "../../contexts/RoomContext";
import { useScopedRoomContext } from "../../contexts/ScopedRoomContext";
import { RIGHT_PANEL_ID } from "../right-panel/panes";
import { ComposerDrawer, createComposerDrawerViewModel } from "./ComposerDrawer";
import {
    closeComposerDrawerPane,
    dockComposerDrawer,
    openComposerDrawerPane,
    useComposerDrawerPaneOpen,
} from "./composerDrawerPane";
import { type StickersTabProps } from "./StickersTab";

interface ComposerDrawerButtonProps extends Omit<StickersTabProps, "onFinished"> {
    /**
     * Inserts an emoji into the composer.
     */
    addEmoji: (unicode: string) => boolean;
    /**
     * Where the composer's menus appear. The drawer opens at the same height and ends on the end of this button.
     */
    menuPosition?: MenuProps;
}

interface ComposerDrawerPopoverProps extends Omit<ComposerDrawerButtonProps, "menuPosition"> {
    onClose: () => void;
    /** Docks the drawer in the side pane, for the room's composer, whose drawer can be docked. */
    onDock?: () => void;
}

function ComposerDrawerPopover({ onClose, onDock, ...drawerProps }: ComposerDrawerPopoverProps): JSX.Element {
    const vm = useCreateAutoDisposedViewModel(() => createComposerDrawerViewModel(onDock));
    return <ComposerDrawer {...drawerProps} vm={vm} onFinished={onClose} />;
}

/**
 * Whether the drawer's focus lock looks after the focused element: not in one of Compound's menus opened from the
 * drawer, such as a sticker's or a GIF's, which keeps the focus itself while it is open and gives it back when it
 * closes. The lock would otherwise pull the focus back into the drawer, and the two would fight forever, freezing the
 * app, when the menu is opened from the keyboard and focuses its first item.
 */
function isOutsideMenu(element: HTMLElement): boolean {
    return !element.closest("[data-radix-menu-content]");
}

/**
 * The emoji button of the Telegram composer layout. It opens a drawer with Emoji, Stickers and GIFs tabs above the
 * composer, or, once the room composer's drawer was docked, opens and closes it in the side pane. A thread's composer,
 * whose thread fills the side pane, always opens it above itself.
 */
export function ComposerDrawerButton({ menuPosition, ...drawerProps }: ComposerDrawerButtonProps): JSX.Element {
    const [menuDisplayed, button, openMenu, closeMenu] = useContextMenu();
    // Taken when the drawer opens: the send button appearing with the first emoji moves this button, and the drawer
    // shouldn't jump under the pointer while emoji are being picked.
    const [besideButton, setBesideButton] = useState<MenuProps>();
    const { timelineRenderingType } = useScopedRoomContext("timelineRenderingType");
    const roomId = drawerProps.room.roomId;
    const dockable = timelineRenderingType === TimelineRenderingType.Room && !drawerProps.relation;
    const docked = useSettingValue("ComposerDrawer.docked") && dockable;
    const paneOpen = useComposerDrawerPaneOpen(roomId);

    const onClick = (ev: ButtonEvent): void => {
        if (docked) {
            if (paneOpen) closeComposerDrawerPane(roomId);
            else openComposerDrawerPane(roomId);
            return;
        }
        if (button.current) setBesideButton(aboveLeftOf(button.current.getBoundingClientRect()));
        openMenu(ev);
    };
    const onDock = (): void => {
        closeMenu();
        void dockComposerDrawer(roomId);
    };

    let drawer: JSX.Element | null = null;
    if (menuDisplayed && besideButton && !docked) {
        // Above the composer like its other menus, with the drawer's end on the end of the button that opened it
        const position = menuPosition ? { ...menuPosition, right: besideButton.right } : besideButton;
        drawer = (
            <ContextMenu
                {...position}
                menuClassName="mx_TelementComposerDrawer_menu"
                onFinished={closeMenu}
                managed={false}
            >
                <FocusLock returnFocus whiteList={isOutsideMenu}>
                    <ComposerDrawerPopover
                        {...drawerProps}
                        onClose={closeMenu}
                        onDock={dockable ? onDock : undefined}
                    />
                </FocusLock>
            </ContextMenu>
        );
    }

    const expanded = docked ? paneOpen : menuDisplayed;
    return (
        <>
            <CollapsibleButton
                className={classNames("mx_MessageComposer_button", {
                    mx_EmojiButton_highlight: expanded,
                })}
                onClick={onClick}
                title={_t("common|emoji")}
                inputRef={button}
                aria-haspopup={docked ? undefined : true}
                aria-expanded={expanded}
                aria-controls={docked ? RIGHT_PANEL_ID : undefined}
            >
                <ReactionIcon />
            </CollapsibleButton>
            {drawer}
        </>
    );
}
