/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import classNames from "classnames";
import { Tooltip } from "@vector-im/compound-web";
import {
    ChevronUpIcon,
    LockSolidIcon,
    MicOnIcon,
    MicOnSolidIcon,
    SendSolidIcon,
    StopSolidIcon,
    VideoCallIcon,
    VideoCallSolidIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";

import { type ViewModel, useViewModel } from "../../../../core/viewmodel";
import styles from "./RecordButtonView.module.css";

/**
 * What the record button records.
 */
export const RecordMode = {
    VOICE: "voice",
    VIDEO: "video",
} as const;

export type RecordMode = (typeof RecordMode)[keyof typeof RecordMode];

/**
 * Where a recording is.
 *
 * `HOLDING`: the button is held down and records until it is let go. `LOCKED`: it was dragged up, records without
 * being held, and the round button sends it. `STOPPED`: it reached its length limit and waits to be sent.
 */
export const RecordPhase = {
    IDLE: "IDLE",
    HOLDING: "HOLDING",
    LOCKED: "LOCKED",
    STOPPED: "STOPPED",
} as const;

export type RecordPhase = (typeof RecordPhase)[keyof typeof RecordPhase];

export interface RecordButtonViewSnapshot {
    /** What the button records. */
    mode: RecordMode;
    /** Where the recording is. */
    phase: RecordPhase;
    /** Accessible name of the button, such as "Video message". */
    label: string;
    /** Shown in a tooltip after the mode switched, explaining how to record: "Hold to record video…". */
    modeHint?: string;
    /** Said to screen readers after the mode switched, such as how to record from the keyboard. */
    modeAnnouncement?: string;
    /** Accessible name of the round button that sends a locked recording. */
    sendLabel: string;
    /** Accessible name of the button that stops a locked voice recording, which shows only then. */
    stopLabel?: string;
    /** How loud the microphone is, from 0 to 1, which the ring around the round button follows. */
    level: number;
    /** How far left the pointer was dragged while holding, in pixels, 0 or less. */
    dragX: number;
    /** How far up the pointer was dragged while holding, in pixels, 0 or less, which the lock follows. */
    dragY: number;
    /** How far the pointer was dragged up towards locking, from 0 to 1. */
    lockProgress: number;
}

export interface RecordButtonViewActions {
    /** The pointer went down on the button at this point of the window. */
    onPressStart: (x: number, y: number) => void;
    /** The pointer that went down on the button moved. */
    onPressMove: (x: number, y: number) => void;
    /** The pointer that went down on the button went up. */
    onPressEnd: () => void;
    /** The browser took the pointer away, as when a touch turns into a scroll. */
    onPressCancel: () => void;
    /** Enter or Space on the button: starts a locked recording. */
    onKeyboardStart: () => void;
    /** Switches the mode: an arrow key on the button, or assistive technology activating it without a pointer or key. */
    onToggleMode: () => void;
    /** The round button of a locked recording: sends it. */
    onSend: () => void;
    /** The stop button of a locked voice recording: stops it for review. */
    onStop: () => void;
}

export type RecordButtonViewModel = ViewModel<RecordButtonViewSnapshot, RecordButtonViewActions>;

export interface RecordButtonViewProps {
    /** View model providing the state and the actions. */
    vm: RecordButtonViewModel;
    /** Class of the small button, so that it looks like the composer's other buttons. */
    className?: string;
}

/** The lock capsule's height with the arrow under the lock, and its width, to which it closes as a circle. */
const LOCK_OPEN_HEIGHT = 56;
const LOCK_WIDTH = 32;

/** Keys that switch between voice and video on the focused button, as they move between a radio group's options. */
const SWITCH_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

/**
 * The composer's record button, as in Telegram: a click switches between voice and video, holding it records. From
 * the keyboard, Enter or Space records and the arrow keys switch. While recording, an accent disc covers it, with a
 * capsule above it showing that dragging up locks the recording: its lock moves up with the pointer while the capsule
 * closes around it. A locked recording's disc sends it.
 */
export function RecordButtonView({ vm, className }: Readonly<RecordButtonViewProps>): JSX.Element {
    const { mode, phase, label, modeHint, modeAnnouncement, sendLabel, stopLabel, level, dragX, dragY, lockProgress } =
        useViewModel(vm);
    const video = mode === RecordMode.VIDEO;

    const onPointerDown = (event: PointerEvent<HTMLButtonElement>): void => {
        if (event.button !== 0) return;
        // Everything the pointer does until it goes up reaches the button, however far it is dragged. Only a pointer
        // that is really down can be captured.
        try {
            event.currentTarget.setPointerCapture(event.pointerId);
        } catch {}
        vm.onPressStart(event.clientX, event.clientY);
    };
    const onPointerMove = (event: PointerEvent<HTMLButtonElement>): void => {
        if (event.buttons & 1) vm.onPressMove(event.clientX, event.clientY);
    };
    const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
        if (SWITCH_KEYS.has(event.key) && phase === RecordPhase.IDLE) {
            event.preventDefault();
            vm.onToggleMode();
            return;
        }
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        if (!event.repeat) vm.onKeyboardStart();
    };
    // Space clicks a button when it goes up, which would switch the mode after starting a recording
    const onKeyUp = (event: KeyboardEvent<HTMLButtonElement>): void => {
        if (event.key === " ") event.preventDefault();
    };
    // Pointers and keys are handled above; a click without either comes from assistive technology
    const onClick = (event: MouseEvent<HTMLButtonElement>): void => {
        if (event.detail === 0 && phase === RecordPhase.IDLE) vm.onToggleMode();
    };

    const recording = phase !== RecordPhase.IDLE;
    const canSend = phase === RecordPhase.LOCKED || phase === RecordPhase.STOPPED;
    const DiscIcon = video ? VideoCallSolidIcon : MicOnSolidIcon;

    return (
        <span className={classNames(styles.root, recording && styles.recording)}>
            {/* The label's tooltip would sit under the round button while recording */}
            <Tooltip
                description={modeHint ?? label}
                open={recording ? false : modeHint ? true : undefined}
                placement="left"
            >
                <button
                    type="button"
                    className={classNames(className, styles.button)}
                    aria-label={label}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={vm.onPressEnd}
                    onPointerCancel={vm.onPressCancel}
                    onKeyDown={onKeyDown}
                    onKeyUp={onKeyUp}
                    onClick={onClick}
                    onContextMenu={(event) => event.preventDefault()}
                >
                    {video ? <VideoCallIcon /> : <MicOnIcon />}
                </button>
            </Tooltip>
            {recording && (
                <span
                    className={styles.discArea}
                    style={canSend ? undefined : { transform: `translateX(${dragX}px)` }}
                    aria-hidden={canSend ? undefined : true}
                >
                    <span className={styles.level} style={{ transform: `scale(${(80 + 40 * level) / 120})` }} />
                    {canSend ? (
                        <button type="button" className={styles.disc} aria-label={sendLabel} onClick={vm.onSend}>
                            <SendSolidIcon width="32" height="32" aria-hidden="true" />
                        </button>
                    ) : (
                        <span className={styles.disc}>
                            <DiscIcon width="32" height="32" />
                        </span>
                    )}
                </span>
            )}
            {phase === RecordPhase.HOLDING && (
                <span
                    className={styles.lock}
                    style={{
                        height: `${LOCK_OPEN_HEIGHT - (LOCK_OPEN_HEIGHT - LOCK_WIDTH) * lockProgress}px`,
                        transform: `translate(-50%, ${dragY}px)`,
                    }}
                    aria-hidden="true"
                    data-testid="record-lock"
                >
                    <LockSolidIcon width="20" height="20" />
                    <ChevronUpIcon
                        className={styles.lockArrow}
                        width="16"
                        height="16"
                        // Gone by halfway, before the capsule's edge reaches it
                        style={{ opacity: Math.max(1 - 2 * lockProgress, 0) }}
                    />
                </span>
            )}
            {phase === RecordPhase.LOCKED && stopLabel && (
                <button
                    type="button"
                    className={classNames(styles.lock, styles.stop)}
                    aria-label={stopLabel}
                    onClick={vm.onStop}
                >
                    <StopSolidIcon width="20" height="20" />
                </button>
            )}
            {/* The recording row says what is recorded */}
            {!recording && (
                <span className={styles.announcement} role="status">
                    {modeAnnouncement}
                </span>
            )}
        </span>
    );
}
