/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import classNames from "classnames";

import { type ViewModel } from "../../../core/viewmodel/ViewModel";
import { useViewModel } from "../../../core/viewmodel/useViewModel";
import { type ChatWallpaperPresetId, getChatWallpaperPreset } from "../presets";
import { WallpaperLayer } from "../WallpaperLayer/WallpaperLayer";
import styles from "./ChatWallpaperView.module.css";

/** How tall a tile of the pattern is behind a timeline: the same doodle size in any window. */
export const CHAT_WALLPAPER_PATTERN_SIZE = 760;

/** What {@link ChatWallpaperView} shows. */
export interface ChatWallpaperViewSnapshot {
    /** The wallpaper, or "none" for no wallpaper. */
    preset: ChatWallpaperPresetId;
    /** How many steps the gradient has moved since the timeline opened. Each new step moves it over half a second. */
    step: number;
    /** The URL of the pattern's SVG. */
    patternUrl: string;
}

/** The view model of {@link ChatWallpaperView}. */
export type ChatWallpaperViewModel = ViewModel<ChatWallpaperViewSnapshot>;

/** Props for {@link ChatWallpaperView}. */
export interface ChatWallpaperViewProps {
    /** The view model of the wallpaper. */
    vm: ChatWallpaperViewModel;
    /** Extra class name for the wallpaper. */
    className?: string;
}

/**
 * The wallpaper behind a timeline, as its container's first child. It fills the container, which doesn't scroll, under
 * what the container holds, so messages scroll over a still wallpaper. The container has to be positioned and a
 * stacking context of its own (`isolation: isolate`), as the wallpaper sits below its content.
 *
 * It carries `data-tl-wallpaper`, with the wallpaper's kind ("gradient" or "pattern"), so that the timeline can draw
 * what is on it to suit. High contrast themes and forced colors draw no wallpaper.
 */
export function ChatWallpaperView({ vm, className }: Readonly<ChatWallpaperViewProps>): JSX.Element | null {
    const { preset, step, patternUrl } = useViewModel(vm);
    const wallpaper = getChatWallpaperPreset(preset);
    if (!wallpaper) return null;

    return (
        <WallpaperLayer
            className={classNames(styles.wallpaper, className)}
            preset={wallpaper}
            step={step}
            patternUrl={patternUrl}
            patternSize={CHAT_WALLPAPER_PATTERN_SIZE}
            data-tl-wallpaper={wallpaper.kind}
            data-testid="chat-wallpaper"
        />
    );
}
