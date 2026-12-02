/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import classNames from "classnames";
import { ChevronLeftIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { type ViewModel, useViewModel } from "../../../../core/viewmodel";
import styles from "./RecordingRowView.module.css";

export interface RecordingRowViewSnapshot {
    /** The recorded length, minutes, seconds and hundredths as Telegram shows them: "0:05,42". */
    recordingTime: string;
    /** What to do to cancel: "Slide to cancel" while holding, "Click outside of circle to cancel" once locked. */
    recordingHint: string;
    /** Whether the hint is the slide to cancel, which has an arrow and follows the pointer. */
    slideToCancel: boolean;
    /** How far left the pointer was dragged, in pixels, 0 or less. */
    dragX: number;
    /** Whether the recording is running, which the dot pulses for. */
    recordingRunning: boolean;
    /** Read out by screen readers when it changes: what is recorded and, every 10 seconds, for how long. */
    recordingAnnouncement: string;
}

export type RecordingRowViewModel = ViewModel<RecordingRowViewSnapshot>;

export interface RecordingRowViewProps {
    /** View model providing the state. */
    vm: RecordingRowViewModel;
    /** Class placing the row over the composer's row. */
    className?: string;
}

/** How far the pointer has to go left to cancel, over which the hint fades. */
const CANCEL_DISTANCE = 120;

/**
 * The composer's row while recording a voice or video message, as in Telegram: a dot in the accent, pulsing while it
 * records, the length, and how to cancel in the middle of the row.
 */
export function RecordingRowView({ vm, className }: Readonly<RecordingRowViewProps>): JSX.Element {
    const { recordingTime, recordingHint, slideToCancel, dragX, recordingRunning, recordingAnnouncement } =
        useViewModel(vm);
    const hintStyle = slideToCancel
        ? { transform: `translateX(${dragX}px)`, opacity: Math.max(1 + dragX / CANCEL_DISTANCE, 0) }
        : undefined;

    return (
        <div className={classNames(className, styles.row)}>
            <span className={classNames(styles.dot, recordingRunning && styles.pulsing)} aria-hidden="true" />
            <span className={styles.time} aria-hidden="true">
                {recordingTime}
            </span>
            <span className={styles.hint} style={hintStyle}>
                {slideToCancel && <ChevronLeftIcon width="20" height="20" aria-hidden="true" />}
                {recordingHint}
            </span>
            <span className={styles.announcement} role="status">
                {recordingAnnouncement}
            </span>
        </div>
    );
}
