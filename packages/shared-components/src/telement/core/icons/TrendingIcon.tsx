/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type SVGProps } from "react";

/**
 * Telegram's trending glyph, a circle around a rising zigzag, drawn on Compound's 24px grid with its 2px line, as
 * Compound has no trending icon.
 */
export function TrendingIcon(props: SVGProps<SVGSVGElement>): JSX.Element {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width="1em"
            height="1em"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            viewBox="0 0 24 24"
            {...props}
        >
            <circle cx="12" cy="12" r="9" />
            <path d="M7.5 15l3.5-3.5 2.5 2.5 3.5-4" />
            <path d="M14 9.5h3.5V13" />
        </svg>
    );
}
