/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    BaseViewModel,
    type ChatWallpaperPickerViewModel as ChatWallpaperPickerViewModelInterface,
    type ChatWallpaperPickerViewSnapshot,
    type ChatWallpaperPresetId,
    isChatWallpaperPresetId,
} from "@element-hq/web-shared-components";

import SettingsStore from "../../../settings/SettingsStore";
import { SettingLevel } from "../../../settings/SettingLevel";
import { CHAT_WALLPAPER_PATTERN_URL } from "../../../telement/wallpaper/patternUrl";

function getChosenPreset(): ChatWallpaperPresetId {
    const preset = SettingsStore.getValue("ChatWallpaper.preset");
    return isChatWallpaperPresetId(preset) ? preset : "none";
}

/** View model of the chat wallpaper picker in Settings › Appearance. The wallpaper is kept on this device. */
export class ChatWallpaperPickerViewModel
    extends BaseViewModel<ChatWallpaperPickerViewSnapshot, object>
    implements ChatWallpaperPickerViewModelInterface
{
    public constructor() {
        super({}, { selected: getChosenPreset(), patternUrl: CHAT_WALLPAPER_PATTERN_URL });
        const watcher = SettingsStore.watchSetting("ChatWallpaper.preset", null, this.onSettingChange);
        this.disposables.track(() => SettingsStore.unwatchSetting(watcher));
    }

    private onSettingChange = (): void => {
        this.snapshot.merge({ selected: getChosenPreset() });
    };

    public select = async (preset: ChatWallpaperPresetId): Promise<void> => {
        this.snapshot.merge({ selected: preset });
        try {
            await SettingsStore.setValue("ChatWallpaper.preset", null, SettingLevel.DEVICE, preset);
        } catch {
            if (!this.isDisposed) this.snapshot.merge({ selected: getChosenPreset() });
        }
    };
}
