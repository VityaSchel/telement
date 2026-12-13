/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect, useLayoutEffect, useRef } from "react";
import classNames from "classnames";

import { useViewModel } from "../../../../core/viewmodel";
import { type VideoNoteBodyViewModel } from "./VideoNoteBodyView";
import styles from "./VideoNoteBodyView.module.css";

/** Props for {@link VideoNoteSlotView}. */
export interface VideoNoteSlotViewProps {
    /** The view model of the note, which the player plays. */
    vm: VideoNoteBodyViewModel;
    /** Told of the place's element, where the player's circle goes, and of null once it goes away. */
    onAnchor: (element: HTMLElement | null) => void;
    /** Optional host CSS class. */
    className?: string;
}

/**
 * The place of a round video message in the timeline while Telement's player plays it: as large as the note, and
 * holding its length, as the player moves the note's circle into it while it shows, so that it keeps playing in other
 * chats. It tells the note whether it is in the part of the timeline that shows, as the note itself does.
 */
export function VideoNoteSlotView({ vm, onAnchor, className }: Readonly<VideoNoteSlotViewProps>): JSX.Element {
    const { diameter, durationLabel, floating } = useViewModel(vm);
    const rootRef = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        onAnchor(rootRef.current);
        return () => onAnchor(null);
    }, [onAnchor]);

    useEffect(() => {
        const target = rootRef.current;
        if (!target || typeof IntersectionObserver === "undefined") return;
        let intersecting = false;
        const report = (): void => vm.onVisibilityChange?.(intersecting, document.visibilityState !== "hidden");
        const observer = new IntersectionObserver(([entry]) => {
            intersecting = entry.isIntersecting;
            report();
        });
        observer.observe(target);
        document.addEventListener("visibilitychange", report);
        return () => {
            observer.disconnect();
            document.removeEventListener("visibilitychange", report);
            // Gone from the timeline, as when another chat opens: the note floats
            vm.onVisibilityChange?.(false, document.visibilityState !== "hidden");
        };
    }, [vm]);

    return (
        <div
            ref={rootRef}
            className={classNames(className, styles.root)}
            style={{ width: diameter }}
            onPointerEnter={() => vm.onHoverChange?.(true)}
            onPointerLeave={() => vm.onHoverChange?.(false)}
        >
            {/* Over the player's circle, outside its round clip, as the note's own view draws it */}
            {durationLabel && !floating && (
                <div className={styles.badges}>
                    <span className={styles.duration}>{durationLabel}</span>
                </div>
            )}
        </div>
    );
}
