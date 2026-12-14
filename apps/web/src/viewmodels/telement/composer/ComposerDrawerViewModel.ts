/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    BaseViewModel,
    type ComposerDrawerViewModel as ComposerDrawerViewModelInterface,
    type ComposerDrawerViewSnapshot,
} from "@element-hq/web-shared-components";

import { _t } from "../../../languageHandler";

/** The drawer's tabs, by id. */
export const ComposerDrawerTabId = {
    Emoji: "emoji",
    Stickers: "stickers",
    Gifs: "gifs",
} as const;

export type ComposerDrawerTabId = (typeof ComposerDrawerTabId)[keyof typeof ComposerDrawerTabId];

export interface ComposerDrawerViewModelProps {
    /** Whether the drawer has a GIFs tab: only where GIF search has a GIPHY key. */
    showGifs?: boolean;
    /** Docks the drawer in the side pane; without it, the drawer doesn't offer to dock. */
    onDock?: () => void;
}

/**
 * View model of the composer's drawer, with its Emoji, Stickers and, where GIF search has a key, GIFs tabs, and where
 * it can be docked in the side pane, a button doing so. Like Telegram, it reopens on the tab the user last used during
 * the session, docked or not.
 */
export class ComposerDrawerViewModel
    extends BaseViewModel<ComposerDrawerViewSnapshot, ComposerDrawerViewModelProps>
    implements ComposerDrawerViewModelInterface
{
    private static lastActiveTab: ComposerDrawerTabId = ComposerDrawerTabId.Emoji;

    private readonly offered: ComposerDrawerTabId[];

    public constructor(props: ComposerDrawerViewModelProps = {}) {
        const offered: ComposerDrawerTabId[] = [ComposerDrawerTabId.Emoji, ComposerDrawerTabId.Stickers];
        if (props.showGifs) offered.push(ComposerDrawerTabId.Gifs);
        const labels: Record<ComposerDrawerTabId, string> = {
            [ComposerDrawerTabId.Emoji]: _t("common|emoji"),
            [ComposerDrawerTabId.Stickers]: _t("telement|composer|stickers"),
            [ComposerDrawerTabId.Gifs]: _t("telement|composer|gifs"),
        };
        const lastActiveTab = ComposerDrawerViewModel.lastActiveTab;
        super(props, {
            tabs: offered.map((id) => ({ id, label: labels[id] })),
            activeTab: offered.includes(lastActiveTab) ? lastActiveTab : ComposerDrawerTabId.Emoji,
            canDock: !!props.onDock,
        });
        this.offered = offered;
    }

    public onTabSelected = (id: string): void => {
        const tab = this.offered.find((offered) => offered === id);
        if (!tab) return;
        ComposerDrawerViewModel.lastActiveTab = tab;
        this.snapshot.merge({ activeTab: tab });
    };

    public dock = (): void => {
        this.props.onDock?.();
    };
}
