/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type Ref, useLayoutEffect, useState } from "react";
import {
    type StickerSuggestionsHandle,
    StickerSuggestionsView,
    type StickerSuggestionsViewModel,
} from "@element-hq/web-shared-components";

/** The timeline above a composer: the room's, or a thread's in the thread panel. */
const TIMELINE = ":scope > .mx_RoomView_timeline, :scope > .mx_ThreadView_timelinePanelWrapper";

/**
 * Half the height of the timeline above the composer holding `element`, kept up to date, as Telegram never lets the
 * suggestions take more of the chat. Undefined until it is measured, or where there is no timeline.
 */
function useHalfTimelineHeight(element: HTMLElement | null): number | undefined {
    const [height, setHeight] = useState<number>();
    useLayoutEffect(() => {
        const timeline = element?.closest(".mx_MessageComposer")?.parentElement?.querySelector(TIMELINE);
        if (!timeline) return;
        const measure = (): void => setHeight(Math.floor(timeline.getBoundingClientRect().height / 2));
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(timeline);
        return () => observer.disconnect();
    }, [element]);
    return height;
}

interface StickerSuggestionsPanelProps {
    vm: StickerSuggestionsViewModel;
    ref?: Ref<StickerSuggestionsHandle>;
}

/**
 * Places the suggested stickers over the timeline, docked above the composer's top line across its width, so they
 * leave the reply preview and the rest of the composer clear, and at most half the timeline's height.
 */
export function StickerSuggestionsPanel({ vm, ref }: Readonly<StickerSuggestionsPanelProps>): JSX.Element {
    const [element, setElement] = useState<HTMLDivElement | null>(null);
    const maxHeight = useHalfTimelineHeight(element);
    return (
        <div ref={setElement} className="mx_TelementStickerSuggestions" style={{ maxHeight }}>
            <StickerSuggestionsView vm={vm} ref={ref} />
        </div>
    );
}
