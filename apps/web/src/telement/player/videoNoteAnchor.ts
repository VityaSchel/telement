/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

type AnchorListener = () => void;
const anchors: HTMLElement[] = [];
const anchorListeners = new Set<AnchorListener>();

/**
 * The place of the playing note in the timeline, where the player's circle goes: the one shown last, as when its thread
 * opens beside the timeline.
 */
export function getVideoNoteAnchor(): HTMLElement | null {
    return anchors.at(-1) ?? null;
}

/** Adds or removes a tile's place for the playing note. */
export function setVideoNoteAnchor(element: HTMLElement, shown: boolean): void {
    const index = anchors.indexOf(element);
    if (shown && index < 0) anchors.push(element);
    else if (!shown && index >= 0) anchors.splice(index, 1);
    else return;
    for (const listener of anchorListeners) listener();
}

/** Calls back whenever the playing note's place changes. */
export function watchVideoNoteAnchor(listener: AnchorListener): () => void {
    anchorListeners.add(listener);
    return () => anchorListeners.delete(listener);
}
