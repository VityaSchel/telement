/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import classNames from "classnames";
import { ComposerDrawerView, useViewModel } from "@element-hq/web-shared-components";

import { EmojiPickerWithRecents } from "../../emojipicker/EmojiPickerWithRecents";
import { ComposerDrawerTab, ComposerDrawerViewModel } from "../../viewmodels/telement/composer/ComposerDrawerViewModel";
import { giphyApiKey } from "../gifs";
import { GifsTab } from "./GifsTab";
import { StickersTab, type StickersTabProps } from "./StickersTab";

export interface ComposerDrawerProps extends Omit<StickersTabProps, "onFinished"> {
    vm: ComposerDrawerViewModel;
    /** Inserts an emoji into the composer. */
    addEmoji: (unicode: string) => boolean;
    /** Closes the drawer once a sticker or GIF is sent or an emoji is picked with Enter; a docked drawer stays open. */
    onFinished: () => void;
    /** Whether the drawer is docked in the side pane rather than shown above the composer. */
    docked?: boolean;
}

/**
 * A view model for the composer's drawer, with a GIFs tab where the build has a GIPHY key (forks' builds have none).
 *
 * @param onDock - Docks the drawer in the side pane, for a drawer that offers to.
 */
export function createComposerDrawerViewModel(onDock?: () => void): ComposerDrawerViewModel {
    return new ComposerDrawerViewModel({ showGifs: giphyApiKey() !== undefined, onDock });
}

/**
 * The composer's drawer of emoji, stickers and GIFs, above the composer or docked in the side pane.
 */
export function ComposerDrawer({ vm, addEmoji, onFinished, docked, ...tabProps }: ComposerDrawerProps): JSX.Element {
    const giphyKey = giphyApiKey();
    const { activeTab } = useViewModel(vm);

    let content: JSX.Element;
    if (activeTab === ComposerDrawerTab.Stickers) {
        content = <StickersTab {...tabProps} onFinished={onFinished} />;
    } else if (activeTab === ComposerDrawerTab.Gifs && giphyKey) {
        content = <GifsTab {...tabProps} apiKey={giphyKey} onFinished={onFinished} />;
    } else {
        content = <EmojiPickerWithRecents onChoose={addEmoji} onFinished={onFinished} showQuickReactions={false} />;
    }

    return (
        <ComposerDrawerView
            vm={vm}
            docked={docked}
            className={classNames("mx_TelementComposerDrawer", { mx_TelementComposerDrawer_docked: docked })}
        >
            {content}
        </ComposerDrawerView>
    );
}
