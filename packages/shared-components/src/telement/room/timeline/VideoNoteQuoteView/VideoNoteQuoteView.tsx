/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import classNames from "classnames";

import { type ViewModel } from "../../../../core/viewmodel/ViewModel";
import { useViewModel } from "../../../../core/viewmodel/useViewModel";
import styles from "./VideoNoteQuoteView.module.css";

/** What {@link VideoNoteQuoteView} shows. */
export interface VideoNoteQuoteViewSnapshot {
    /** What the quote calls the note: "Video message". */
    label: string;
    /**
     * The note's still, drawn in the round thumbnail. Without one the thumbnail is a plain circle: while the still is
     * loaded or decrypted, when media is hidden, and when the note has no still.
     */
    thumbnailSrc?: string;
}

/** The view model of {@link VideoNoteQuoteView}. */
export type VideoNoteQuoteViewModel = ViewModel<VideoNoteQuoteViewSnapshot>;

/** Props for {@link VideoNoteQuoteView}. */
export interface VideoNoteQuoteViewProps {
    /** The view model of the quote's body. */
    vm: VideoNoteQuoteViewModel;
    /** Extra class name for the quote's body. */
    className?: string;
}

/**
 * The body of a reply quote of a round video note, as Telegram draws it: the note's still in a small circle and
 * "Video message" beside it, in the timeline's reply quotes and the composer's reply preview. The still only
 * illustrates the label, so it is hidden from screen readers.
 */
export function VideoNoteQuoteView({ vm, className }: Readonly<VideoNoteQuoteViewProps>): JSX.Element {
    const { label, thumbnailSrc } = useViewModel(vm);
    return (
        <div className={classNames(styles.quote, className)}>
            {/* The row has its own box, as a reply quote clamps its body's direct children to lines of text */}
            <div className={styles.row}>
                <span className={styles.thumbnail} aria-hidden={true} data-testid="video-note-quote-thumbnail">
                    {thumbnailSrc ? <img className={styles.image} src={thumbnailSrc} alt="" /> : null}
                </span>
                <span className={styles.label}>{label}</span>
            </div>
        </div>
    );
}
