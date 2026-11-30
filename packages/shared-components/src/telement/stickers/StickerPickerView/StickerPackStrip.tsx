/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";
import classNames from "classnames";
import { FavouriteIcon, HistoryIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { _t } from "../../../core/i18n/i18n";
import styles from "./StickerPickerView.module.css";

/**
 * A tab of the sticker picker's pack strip, which scrolls to its section.
 */
export interface StickerPickerTab {
    /** The ID of the section it scrolls to. */
    id: string;
    kind: "favorites" | "recent" | "pack";
    /** The tab's name, its tooltip. */
    label: string;
    /** A pack's icon. */
    iconSrc?: string;
    /** Whether the icon is a room's avatar, which is round, rather than a sticker or a pack's own icon. */
    round?: boolean;
}

interface StickerPackStripProps {
    tabs: StickerPickerTab[];
    selectedTab?: string;
    onTabSelected: (id: string) => void;
    /** The ID of the grid the tabs scroll, while there is one. */
    controlsId?: string;
    /** A button after the tabs, such as "Create a pack". */
    endButton?: ReactNode;
}

const TAB_KEYS: Record<string, (index: number, count: number) => number> = {
    ArrowLeft: (index, count) => (index - 1 + count) % count,
    ArrowRight: (index, count) => (index + 1) % count,
    Home: () => 0,
    End: (_index, count) => count - 1,
};

/**
 * The strip at the top of the sticker picker: favorites (a star), recent (a clock), then each pack's icon, scrolling
 * sideways when they don't fit, and a button after them that stays in view. The selected tab follows the grid's scrolling and is marked with a line under it, as
 * in the emoji picker; arrow keys, Home and End move between tabs.
 */
export function StickerPackStrip({
    tabs,
    selectedTab,
    onTabSelected,
    controlsId,
    endButton,
}: Readonly<StickerPackStripProps>): JSX.Element {
    const tabRefs = useRef(new Map<string, HTMLButtonElement>());
    // Only one tab takes the focus from Tab and the drawer's focus lock: the selected one, else the first
    const focusableTab = tabs.some((tab) => tab.id === selectedTab) ? selectedTab : tabs[0]?.id;

    useEffect(() => {
        if (selectedTab) tabRefs.current.get(selectedTab)?.scrollIntoView({ block: "nearest", inline: "nearest" });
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
        <div className={styles.strip}>
            <nav
                className={styles.tabs}
                role="tablist"
                aria-label={_t("telement|stickers|packs")}
                onKeyDown={onKeyDown}
            >
                {tabs.map((tab) => {
                    const selected = tab.id === selectedTab;
                    let icon: ReactNode;
                    if (tab.kind === "favorites") icon = <FavouriteIcon aria-hidden className={styles.tabGlyph} />;
                    else if (tab.kind === "recent") icon = <HistoryIcon aria-hidden className={styles.tabGlyph} />;
                    else {
                        icon = (
                            <img
                                className={classNames(styles.tabIcon, { [styles.tabIconRound]: tab.round })}
                                src={tab.iconSrc}
                                alt=""
                                draggable={false}
                            />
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
                                [styles.tabSelected]: selected,
                                [styles.tabWithGlyph]: tab.kind !== "pack",
                            })}
                            title={tab.label}
                            aria-label={tab.label}
                            aria-selected={selected}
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
            {endButton}
        </div>
    );
}
