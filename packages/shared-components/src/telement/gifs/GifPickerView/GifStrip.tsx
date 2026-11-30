/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";
import classNames from "classnames";
import { HistoryIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { _t } from "../../../core/i18n/i18n";
import { TrendingIcon } from "../../core/icons/TrendingIcon";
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

const TAB_KEYS: Record<string, (index: number, count: number) => number> = {
    ArrowLeft: (index, count) => (index - 1 + count) % count,
    ArrowRight: (index, count) => (index + 1) % count,
    Home: () => 0,
    End: (_index, count) => count - 1,
};

/**
 * The strip at the top of the GIFs tab, as in Telegram: the user's GIFs (a clock), Trending, then emoji, scrolling
 * sideways when they don't fit. Each is its own list; the selected one is marked with the sticker strip's line, and
 * arrow keys, Home and End move between them.
 */
export function GifStrip({ tabs, selectedTab, onTabSelected, controlsId }: Readonly<GifStripProps>): JSX.Element {
    const tabRefs = useRef(new Map<string, HTMLButtonElement>());
    // Only one tab takes the focus from Tab and the drawer's focus lock: the selected one, else the first
    const focusableTab = tabs.some((tab) => tab.id === selectedTab) ? selectedTab : tabs[0]?.id;

    useEffect(() => {
        tabRefs.current.get(selectedTab)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }, [selectedTab]);

    const onKeyDown = (event: KeyboardEvent): void => {
        const move = TAB_KEYS[event.key];
        if (!move || tabs.length === 0) return;
        event.preventDefault();
        event.stopPropagation();
        const index = tabs.findIndex((tab) => tab.id === focusableTab);
        const next = tabs[move(Math.max(index, 0), tabs.length)];
        onTabSelected(next.id);
        tabRefs.current.get(next.id)?.focus();
    };

    return (
        <nav className={styles.strip} role="tablist" aria-label={_t("telement|gifs|lists")} onKeyDown={onKeyDown}>
            {tabs.map((tab) => {
                let icon: ReactNode;
                if (tab.kind === "saved") icon = <HistoryIcon aria-hidden className={styles.tabGlyph} />;
                else if (tab.kind === "trending") icon = <TrendingIcon aria-hidden className={styles.tabGlyph} />;
                else {
                    icon = (
                        <span aria-hidden className={styles.tabEmoji}>
                            {tab.emoji}
                        </span>
                    );
                }
                return (
                    <button
                        key={tab.id}
                        ref={(element) => {
                            if (element) tabRefs.current.set(tab.id, element);
                            else tabRefs.current.delete(tab.id);
                        }}
                        type="button"
                        role="tab"
                        className={classNames(styles.tab, {
                            [styles.tabSelected]: tab.id === selectedTab,
                            [styles.tabWithGlyph]: tab.kind !== "emoji",
                        })}
                        title={tab.kind === "emoji" ? undefined : tab.label}
                        aria-label={tab.label}
                        aria-selected={tab.id === selectedTab}
                        aria-controls={controlsId}
                        tabIndex={tab.id === focusableTab ? 0 : -1}
                        // The drawer's focus lock focuses this, leaving the search field at rest
                        data-autofocus={tab.id === focusableTab || undefined}
                        onClick={() => onTabSelected(tab.id)}
                    >
                        {icon}
                    </button>
                );
            })}
        </nav>
    );
}
