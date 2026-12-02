/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type KeyboardEvent, useState } from "react";
import classNames from "classnames";

import { type ViewModel, useViewModel } from "../../../../core/viewmodel";
import { _t, getLocale } from "../../../../core/i18n/i18n";
import styles from "./PlaybackSpeedButtonView.module.css";

export interface PlaybackSpeedButtonViewSnapshot {
    /**
     * How fast voice and video messages play, as a multiple of their own speed: 1, 1.5, 2 or 3.
     */
    speed: number;
}

export interface PlaybackSpeedButtonViewActions {
    /**
     * Invoked when the user clicks the pill, which moves to the next speed.
     */
    onClick: () => void;
}

export type PlaybackSpeedButtonViewModel = ViewModel<PlaybackSpeedButtonViewSnapshot, PlaybackSpeedButtonViewActions>;

interface PlaybackSpeedButtonViewProps {
    /**
     * View model providing the speed and the click.
     */
    vm: PlaybackSpeedButtonViewModel;
    /**
     * Extra class name for the pill.
     */
    className?: string;
}

export interface PlaybackSpeedButtonProps {
    /**
     * The speed shown, as a multiple of the message's own speed.
     */
    speed: number;
    /**
     * Invoked when the user clicks the pill.
     */
    onClick?: () => void;
    /**
     * Whether the pill sits over a picture, which takes the dark fill and white text of the badges over media.
     */
    overMedia?: boolean;
    /**
     * Extra class name for the pill.
     */
    className?: string;
}

/**
 * The speed as the pill shows it: "1×", "1.5×".
 */
export function formatPlaybackSpeed(speed: number): string {
    let number: string;
    try {
        number = new Intl.NumberFormat(getLocale()).format(speed);
    } catch {
        number = String(speed);
    }
    return _t("telement|playback_speed|value", { speed: number });
}

/**
 * Telegram's pill beside the length of a voice or video message, with the speed it plays at, which a click moves to the
 * next one. Only the pill the user clicked reads the new speed out, as every pill on screen changes with it.
 */
export function PlaybackSpeedButton({
    speed,
    onClick,
    overMedia,
    className,
}: Readonly<PlaybackSpeedButtonProps>): JSX.Element {
    const [clicked, setClicked] = useState(false);
    const label = _t("telement|playback_speed|label", { speed: formatPlaybackSpeed(speed) });

    // Enter and Space belong to the pill, not to the player around it, which plays or pauses on Space
    const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
        if (event.key === "Enter" || event.key === " ") event.stopPropagation();
    };

    return (
        <>
            <button
                type="button"
                className={classNames(styles.pill, overMedia && styles.overMedia, className)}
                aria-label={label}
                onClick={() => {
                    setClicked(true);
                    onClick?.();
                }}
                onKeyDown={onKeyDown}
            >
                {formatPlaybackSpeed(speed)}
            </button>
            <span className={styles.announcement} role="status">
                {clicked ? label : ""}
            </span>
        </>
    );
}

/**
 * The playback speed pill of a voice message, beside its length.
 */
export function PlaybackSpeedButtonView({ vm, className }: Readonly<PlaybackSpeedButtonViewProps>): JSX.Element {
    const { speed } = useViewModel(vm);
    return <PlaybackSpeedButton speed={speed} onClick={vm.onClick} className={className} />;
}
