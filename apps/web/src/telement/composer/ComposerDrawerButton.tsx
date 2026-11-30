/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useState } from "react";
import classNames from "classnames";
import FocusLock from "react-focus-lock";
import { ReactionIcon } from "@vector-im/compound-design-tokens/assets/web/icons";
import { ComposerDrawerView, useCreateAutoDisposedViewModel, useViewModel } from "@element-hq/web-shared-components";

import { _t } from "../../languageHandler";
import ContextMenu, { aboveLeftOf, type MenuProps, useContextMenu } from "../../components/structures/ContextMenu";
import { type ButtonEvent } from "../../components/views/elements/AccessibleButton";
import { CollapsibleButton } from "../../components/views/rooms/CollapsibleButton";
import { EmojiPickerWithRecents } from "../../emojipicker/EmojiPickerWithRecents";
import { ComposerDrawerTab, ComposerDrawerViewModel } from "../../viewmodels/telement/composer/ComposerDrawerViewModel";
import { giphyApiKey } from "../gifs";
import { GifsTab } from "./GifsTab";
import { StickersTab, type StickersTabProps } from "./StickersTab";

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

interface ComposerDrawerProps extends Omit<ComposerDrawerButtonProps, "menuPosition"> {
    onClose: () => void;
}

function ComposerDrawer({ addEmoji, onClose, ...tabProps }: ComposerDrawerProps): JSX.Element {
    // Builds without a GIPHY key, such as forks', have no GIFs tab
    const giphyKey = giphyApiKey();
    const vm = useCreateAutoDisposedViewModel(() => new ComposerDrawerViewModel({ showGifs: giphyKey !== undefined }));
    const { activeTab } = useViewModel(vm);

    let content: JSX.Element;
    if (activeTab === ComposerDrawerTab.Stickers) {
        content = <StickersTab {...tabProps} onFinished={onClose} />;
    } else if (activeTab === ComposerDrawerTab.Gifs && giphyKey) {
        content = <GifsTab {...tabProps} apiKey={giphyKey} onFinished={onClose} />;
    } else {
        content = <EmojiPickerWithRecents onChoose={addEmoji} onFinished={onClose} showQuickReactions={false} />;
    }

    return (
        <ComposerDrawerView vm={vm} className="mx_TelementComposerDrawer">
            {content}
        </ComposerDrawerView>
    );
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
 * composer.
 */
export function ComposerDrawerButton({ menuPosition, ...drawerProps }: ComposerDrawerButtonProps): JSX.Element {
    const [menuDisplayed, button, openMenu, closeMenu] = useContextMenu();
    // Taken when the drawer opens: the send button appearing with the first emoji moves this button, and the drawer
    // shouldn't jump under the pointer while emoji are being picked.
    const [besideButton, setBesideButton] = useState<MenuProps>();

    const onClick = (ev: ButtonEvent): void => {
        if (button.current) setBesideButton(aboveLeftOf(button.current.getBoundingClientRect()));
        openMenu(ev);
    };

    let drawer: JSX.Element | null = null;
    if (menuDisplayed && besideButton) {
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
                    <ComposerDrawer {...drawerProps} onClose={closeMenu} />
                </FocusLock>
            </ContextMenu>
        );
    }

    return (
        <>
            <CollapsibleButton
                className={classNames("mx_MessageComposer_button", {
                    mx_EmojiButton_highlight: menuDisplayed,
                })}
                onClick={onClick}
                title={_t("common|emoji")}
                inputRef={button}
                aria-haspopup={true}
                aria-expanded={menuDisplayed}
            >
                <ReactionIcon />
            </CollapsibleButton>
            {drawer}
        </>
    );
}
