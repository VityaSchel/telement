/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type RefObject, useEffect } from "react";

import { type VideoNoteBodyViewModel } from "./VideoNoteBodyView";

/**
 * Tells the view model whether the note is on screen: in the part of its scrolling timeline that shows, in a window
 * that isn't hidden.
 */
export function useNoteVisibility(
    element: RefObject<HTMLElement | null>,
    vm: VideoNoteBodyViewModel,
    {
        enabled = true,
        reportGoneOnCleanup = false,
    }: {
        /** Whether to watch the element at all. */
        enabled?: boolean;
        /** Whether to report the note out of the timeline once the element goes away. */
        reportGoneOnCleanup?: boolean;
    } = {},
): void {
    useEffect(() => {
        const target = element.current;
        if (!enabled || !target || typeof IntersectionObserver === "undefined") return;
        let intersecting = false;
        const report = (): void => vm.onVisibilityChange(intersecting, document.visibilityState !== "hidden");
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
            if (reportGoneOnCleanup) vm.onVisibilityChange(false, document.visibilityState !== "hidden");
        };
    }, [element, vm, enabled, reportGoneOnCleanup]);
}
