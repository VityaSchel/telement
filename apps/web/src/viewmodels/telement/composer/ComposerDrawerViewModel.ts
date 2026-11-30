/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { BaseViewModel, type ComposerDrawerViewSnapshot } from "@element-hq/web-shared-components";

import { _t } from "../../../languageHandler";

export const ComposerDrawerTab = {
    Emoji: "emoji",
    Stickers: "stickers",
} as const;

export type ComposerDrawerTab = (typeof ComposerDrawerTab)[keyof typeof ComposerDrawerTab];

const TABS: ComposerDrawerTab[] = [ComposerDrawerTab.Emoji, ComposerDrawerTab.Stickers];

function isTab(id: string): id is ComposerDrawerTab {
    return TABS.some((tab) => tab === id);
}

/**
 * View model of the composer's drawer, with its Emoji and Stickers tabs. Like Telegram, it reopens on the tab the user
 * last used during the session.
 */
export class ComposerDrawerViewModel extends BaseViewModel<ComposerDrawerViewSnapshot, Record<string, never>> {
    private static lastActiveTab: ComposerDrawerTab = ComposerDrawerTab.Emoji;

    public constructor() {
        super(
            {},
            {
                tabs: [
                    { id: ComposerDrawerTab.Emoji, label: _t("common|emoji") },
                    { id: ComposerDrawerTab.Stickers, label: _t("telement|composer|stickers") },
                ],
                activeTab: ComposerDrawerViewModel.lastActiveTab,
            },
        );
    }

    public onTabSelected = (id: string): void => {
        if (!isTab(id)) return;
        ComposerDrawerViewModel.lastActiveTab = id;
        this.snapshot.merge({ activeTab: id });
    };
}
