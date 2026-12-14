/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { useMemo, useState } from "react";

/**
 * The handlers {@link useHoverOrFocus} gives, to spread on the element it watches.
 */
export interface HoverOrFocusHandlers {
    onMouseEnter: () => void;
    onMouseLeave: () => void;
    onFocus: () => void;
    onBlur: () => void;
}

/**
 * Whether the pointer is over an element or it has the focus, as a sticker that plays only while hovered or focused
 * needs to know, with the handlers that track it.
 */
export function useHoverOrFocus(): [active: boolean, handlers: HoverOrFocusHandlers] {
    const [active, setActive] = useState(false);
    const handlers = useMemo<HoverOrFocusHandlers>(
        () => ({
            onMouseEnter: () => setActive(true),
            onMouseLeave: () => setActive(false),
            onFocus: () => setActive(true),
            onBlur: () => setActive(false),
        }),
        [],
    );
    return [active, handlers];
}
