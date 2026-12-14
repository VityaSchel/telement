/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** The timeline above a composer: the room's, or a thread's in the thread panel. */
const TIMELINE = ":scope > .mx_RoomView_timeline, :scope > .mx_ThreadView_timelinePanelWrapper";

/**
 * Finds the timeline above the composer holding `element`, if there is one.
 */
export function findComposerTimeline(element: Element): HTMLElement | null {
    return element.closest(".mx_MessageComposer")?.parentElement?.querySelector<HTMLElement>(TIMELINE) ?? null;
}
