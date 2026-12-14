/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type CSSProperties, type JSX, useCallback, useEffect, useRef, useState } from "react";
import classNames from "classnames";
import { IconButton } from "@vector-im/compound-web";
import { CloseIcon, PauseSolidIcon, PlaySolidIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { _t } from "../../../core/i18n/i18n";
import { type ViewModel, useViewModel } from "../../../core/viewmodel";
import styles from "./MessagePlayerView.module.css";
import { controlIconButtonProps } from "../../core/controlIconButtonProps";

/** The slowest and fastest speeds of Telegram's speed menu, and its step. */
export const PLAYER_SPEED_RANGE = { min: 0.2, max: 2.5, step: 0.1 } as const;

export interface MessagePlayerViewSnapshot {
    /** Who sent the message that plays. */
    sender: string;
    /** What the message is. */
    kind: "voice" | "video";
    /** Whether it plays now. */
    playing: boolean;
    /** How far it has played, from 0 to 1. */
    progress: number;
    /** How far it has played, as the timeline shows lengths: "0:07". */
    time: string;
    /** Whether there is a voice or video message before it in its chat. */
    hasPrevious: boolean;
    /** Whether there is one after it. */
    hasNext: boolean;
    /** The speed voice and video messages play at, as a multiple of their own. */
    speed: number;
}

export interface MessagePlayerViewActions {
    togglePlay: () => void;
    previous: () => void;
    next: () => void;
    /** Stops the message and closes the player. */
    close: () => void;
    /** Shows the message in its chat. */
    openMessage: () => void;
    /** Moves the message to this point, from 0 to 1. */
    seek: (fraction: number) => void;
    /** Plays voice and video messages at this speed. */
    setSpeed: (speed: number) => void;
}

export type MessagePlayerViewModel = ViewModel<MessagePlayerViewSnapshot, MessagePlayerViewActions>;

/** Props for {@link MessagePlayerView}. */
export interface MessagePlayerViewProps {
    /** The view model of the player. */
    vm: MessagePlayerViewModel;
    /** Extra class name for the pane. */
    className?: string;
}

/** The speed as Telegram writes it: "1.5x", "1x". */
export function formatPlayerSpeed(speed: number): string {
    return `${Number(speed.toFixed(1))}x`;
}

function PreviousIcon(): JSX.Element {
    return (
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden>
            <rect x="5" y="5" width="2.5" height="14" rx="1.25" />
            <path d="M18.2 5.6a1 1 0 0 1 1.55.84v11.12a1 1 0 0 1-1.55.84l-8.4-5.56a1 1 0 0 1 0-1.68z" />
        </svg>
    );
}

function NextIcon(): JSX.Element {
    return (
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden>
            <rect x="16.5" y="5" width="2.5" height="14" rx="1.25" />
            <path d="M5.8 5.6a1 1 0 0 0-1.55.84v11.12a1 1 0 0 0 1.55.84l8.4-5.56a1 1 0 0 0 0-1.68z" />
        </svg>
    );
}

/** The speed button and its menu: Telegram's slider from 0.2x to 2.5x, and Set to default. */
function SpeedMenu({ vm, speed }: Readonly<{ vm: MessagePlayerViewModel; speed: number }>): JSX.Element {
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);

    // Closing the menu takes its focused slider away, so the focus goes back to the button rather than to the page
    const close = useCallback((): void => {
        setOpen(false);
        buttonRef.current?.focus();
    }, []);

    // A press outside the menu or Escape closes it, as other menus close; a press outside takes the focus itself
    useEffect(() => {
        if (!open) return;
        const onPointerDown = (event: PointerEvent): void => {
            if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
        };
        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            close();
        };
        document.addEventListener("pointerdown", onPointerDown, true);
        document.addEventListener("keydown", onKeyDown, true);
        return () => {
            document.removeEventListener("pointerdown", onPointerDown, true);
            document.removeEventListener("keydown", onKeyDown, true);
        };
    }, [open, close]);

    const label = _t("telement|player|speed", { speed: formatPlayerSpeed(speed) });
    const fill = (speed - PLAYER_SPEED_RANGE.min) / (PLAYER_SPEED_RANGE.max - PLAYER_SPEED_RANGE.min);
    return (
        <div ref={rootRef} className={styles.speed}>
            <button
                ref={buttonRef}
                type="button"
                className={classNames(styles.speedButton, { [styles.speedChanged]: speed !== 1 })}
                aria-label={label}
                aria-expanded={open}
                aria-haspopup="dialog"
                onClick={() => setOpen(!open)}
            >
                {formatPlayerSpeed(speed)}
            </button>
            {open && (
                <div className={styles.speedMenu} role="dialog" aria-label={_t("telement|player|speed_menu")}>
                    <div className={styles.speedRow}>
                        <span className={styles.speedValue} aria-hidden>
                            {formatPlayerSpeed(speed)}
                        </span>
                        <input
                            className={styles.speedSlider}
                            type="range"
                            min={PLAYER_SPEED_RANGE.min}
                            max={PLAYER_SPEED_RANGE.max}
                            step={PLAYER_SPEED_RANGE.step}
                            value={speed}
                            aria-label={_t("telement|player|speed_menu")}
                            aria-valuetext={formatPlayerSpeed(speed)}
                            style={{ "--slider-fill": fill } as CSSProperties}
                            onChange={(event) => vm.setSpeed(Number(event.target.value))}
                            // The menu opens to change the speed, so its slider takes the focus for the arrow keys
                            autoFocus
                        />
                    </div>
                    <button
                        type="button"
                        className={styles.speedDefault}
                        disabled={speed === 1}
                        onClick={() => {
                            vm.setSpeed(1);
                            close();
                        }}
                    >
                        {_t("telement|player|speed_default")}
                    </button>
                </div>
            )}
        </div>
    );
}

/**
 * The player's pane under the chat's header, made like the pinned messages banner: previous, play or pause, next, the
 * sender and kind with the time (opens the message), the speed menu and close, over a draggable progress line.
 *
 * @example
 * ```tsx
 * <MessagePlayerView vm={messagePlayerViewModel} />
 * ```
 */
export function MessagePlayerView({ vm, className }: Readonly<MessagePlayerViewProps>): JSX.Element {
    const { sender, kind, playing, progress, time, hasPrevious, hasNext, speed } = useViewModel(vm);
    const kindLabel = kind === "voice" ? _t("telement|player|voice_message") : _t("telement|player|video_message");

    return (
        <div className={classNames(styles.pane, className)} role="region" aria-label={_t("telement|player|label")}>
            <div className={styles.controls}>
                <IconButton
                    {...controlIconButtonProps}
                    disabled={!hasPrevious}
                    onClick={vm.previous}
                    tooltip={_t("telement|player|previous")}
                    aria-label={_t("telement|player|previous")}
                >
                    <PreviousIcon />
                </IconButton>
                <IconButton
                    {...controlIconButtonProps}
                    onClick={vm.togglePlay}
                    tooltip={playing ? _t("action|pause") : _t("action|play")}
                    aria-label={playing ? _t("action|pause") : _t("action|play")}
                >
                    {playing ? <PauseSolidIcon /> : <PlaySolidIcon />}
                </IconButton>
                <IconButton
                    {...controlIconButtonProps}
                    disabled={!hasNext}
                    onClick={vm.next}
                    tooltip={_t("telement|player|next")}
                    aria-label={_t("telement|player|next")}
                >
                    <NextIcon />
                </IconButton>
            </div>
            <button type="button" className={styles.main} onClick={vm.openMessage}>
                <span className={styles.sender}>{sender}</span>
                <span className={styles.subtitle}>
                    {kindLabel}
                    <span className={styles.time}>{time}</span>
                </span>
            </button>
            <SpeedMenu vm={vm} speed={speed} />
            <IconButton
                {...controlIconButtonProps}
                onClick={vm.close}
                tooltip={_t("telement|player|close")}
                aria-label={_t("telement|player|close")}
            >
                <CloseIcon />
            </IconButton>
            <input
                className={styles.progress}
                type="range"
                min={0}
                max={1000}
                step={1}
                value={Math.round(progress * 1000)}
                aria-label={_t("telement|player|position")}
                aria-valuetext={time}
                style={{ "--progress": progress } as CSSProperties}
                onChange={(event) => vm.seek(Number(event.target.value) / 1000)}
            />
        </div>
    );
}
