/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { ChatWallpaperPickerView, useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import { _t } from "../../languageHandler";
import { SettingsSubsection } from "../../components/views/settings/shared/SettingsSubsection";
import { ChatWallpaperPickerViewModel } from "../../viewmodels/telement/settings/ChatWallpaperPickerViewModel";

/** The Chat wallpaper group of Settings › Appearance, under Theme: the wallpapers to choose from. */
export function ChatWallpaperPanel(): JSX.Element {
    const vm = useCreateAutoDisposedViewModel(() => new ChatWallpaperPickerViewModel());
    return (
        <SettingsSubsection
            heading={_t("telement|settings|chat_wallpaper")}
            description={_t("telement|settings|chat_wallpaper_description")}
            data-testid="chatWallpaperPanel"
        >
            <ChatWallpaperPickerView vm={vm} />
        </SettingsSubsection>
    );
}
