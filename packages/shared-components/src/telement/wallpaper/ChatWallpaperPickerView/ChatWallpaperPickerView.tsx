/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useId } from "react";
import classNames from "classnames";
import BlockIcon from "@vector-im/compound-design-tokens/assets/web/icons/block";
import CheckIcon from "@vector-im/compound-design-tokens/assets/web/icons/check";

import { type ViewModel } from "../../../core/viewmodel/ViewModel";
import { useViewModel } from "../../../core/viewmodel/useViewModel";
import { _t } from "../../../core/i18n/i18n";
import { CHAT_WALLPAPER_PRESET_IDS, type ChatWallpaperPresetId, getChatWallpaperPreset } from "../presets";
import { WallpaperLayer } from "../WallpaperLayer/WallpaperLayer";
import styles from "./ChatWallpaperPickerView.module.css";

/** How tall a tile of the pattern is in a preview, so that a preview shows several doodles. */
const PREVIEW_PATTERN_SIZE = 320;

/** What {@link ChatWallpaperPickerView} shows. */
export interface ChatWallpaperPickerViewSnapshot {
    /** The wallpaper chosen. */
    selected: ChatWallpaperPresetId;
    /** The URL of the pattern's SVG. */
    patternUrl: string;
}

/** What {@link ChatWallpaperPickerView} can do. */
export interface ChatWallpaperPickerViewActions {
    /** Chooses a wallpaper. */
    select: (preset: ChatWallpaperPresetId) => void;
}

/** The view model of {@link ChatWallpaperPickerView}. */
export type ChatWallpaperPickerViewModel = ViewModel<ChatWallpaperPickerViewSnapshot, ChatWallpaperPickerViewActions>;

/** Props for {@link ChatWallpaperPickerView}. */
export interface ChatWallpaperPickerViewProps {
    /** The view model of the picker. */
    vm: ChatWallpaperPickerViewModel;
    /** Extra class name for the picker. */
    className?: string;
}

function presetName(preset: ChatWallpaperPresetId): string {
    switch (preset) {
        case "blue":
            return _t("telement|wallpaper|blue");
        case "meadow":
            return _t("telement|wallpaper|meadow");
        case "lavender":
            return _t("telement|wallpaper|lavender");
        case "peach":
            return _t("telement|wallpaper|peach");
        case "pattern":
            return _t("telement|wallpaper|pattern");
        case "none":
            return _t("telement|wallpaper|none");
    }
}

/**
 * The chat wallpapers to choose from, as a row of tiles that wraps: each a small preview of the wallpaper in the current
 * theme's colors, with its name under it, and None as the page's color with a crossed-out circle. The chosen tile has
 * an accent ring and a check. The tiles are radio buttons of one group: Tab reaches the chosen one and the arrow keys
 * choose another.
 */
export function ChatWallpaperPickerView({ vm, className }: Readonly<ChatWallpaperPickerViewProps>): JSX.Element {
    const { selected, patternUrl } = useViewModel(vm);
    const name = useId();

    return (
        <div
            className={classNames(styles.picker, className)}
            role="radiogroup"
            aria-label={_t("telement|wallpaper|picker_label")}
        >
            {CHAT_WALLPAPER_PRESET_IDS.map((id) => {
                const preset = getChatWallpaperPreset(id);
                const checked = id === selected;
                return (
                    <label key={id} className={styles.tile}>
                        <input
                            className={styles.input}
                            type="radio"
                            name={name}
                            value={id}
                            checked={checked}
                            onChange={() => vm.select(id)}
                        />
                        <span className={styles.preview} data-testid={`chat-wallpaper-preview-${id}`}>
                            {preset ? (
                                <WallpaperLayer
                                    preset={preset}
                                    step={0}
                                    patternUrl={patternUrl}
                                    patternSize={PREVIEW_PATTERN_SIZE}
                                />
                            ) : (
                                <BlockIcon className={styles.noneIcon} aria-hidden={true} />
                            )}
                            {checked && (
                                <span className={styles.check}>
                                    <CheckIcon aria-hidden={true} />
                                </span>
                            )}
                        </span>
                        <span className={styles.name}>{presetName(id)}</span>
                    </label>
                );
            })}
        </div>
    );
}
