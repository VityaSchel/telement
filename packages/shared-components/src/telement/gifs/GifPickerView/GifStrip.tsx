/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { HistoryIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { _t } from "../../../core/i18n/i18n";
import { TrendingIcon } from "../../core/icons/TrendingIcon";
import { PickerTabStrip, type PickerTab } from "../../core/PickerTabStrip";
import styles from "./GifPickerView.module.css";

/**
 * A list of GIFs the strip at the top of the GIFs tab offers.
 */
export interface GifPickerTab {
    id: string;
    /** The user's GIFs (a clock), GIPHY's trending GIFs, or GIPHY's GIFs for a word, shown as its emoji. */
    kind: "saved" | "trending" | "emoji";
    /** The tab's name for assistive technologies, and its tooltip unless it is an emoji. */
    label: string;
    /** The emoji an emoji tab shows. */
    emoji?: string;
}

interface GifStripProps {
    tabs: GifPickerTab[];
    selectedTab: string;
    onTabSelected: (id: string) => void;
    /** The ID of the grid the tabs fill, while there is one. */
    controlsId?: string;
}

function pickerTab({ id, kind, label, emoji }: GifPickerTab): PickerTab {
    if (kind === "emoji") {
        const icon = (
            <span aria-hidden className={styles.tabEmoji}>
                {emoji}
            </span>
        );
        return { id, label, icon, showTitle: false };
    }
    const Icon = kind === "saved" ? HistoryIcon : TrendingIcon;
    return { id, label, icon: <Icon aria-hidden />, glyph: true };
}

/**
 * The strip at the top of the GIFs tab, as in Telegram: the user's GIFs (a clock), Trending, then emoji, scrolling
 * sideways when they don't fit. Each is its own list.
 */
export function GifStrip({ tabs, selectedTab, onTabSelected, controlsId }: Readonly<GifStripProps>): JSX.Element {
    return (
        <PickerTabStrip
            tabs={tabs.map(pickerTab)}
            selectedTab={selectedTab}
            onTabSelected={onTabSelected}
            controlsId={controlsId}
            ariaLabel={_t("telement|gifs|lists")}
        />
    );
}
