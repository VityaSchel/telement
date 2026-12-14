/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import classNames from "classnames";
import { FavouriteIcon, HistoryIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { _t } from "../../../core/i18n/i18n";
import { PickerTabStrip, type PickerStripButton, type PickerTab } from "../../core/PickerTabStrip";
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
    endButton?: PickerStripButton;
}

function pickerTab({ id, kind, label, iconSrc, round }: StickerPickerTab): PickerTab {
    if (kind === "pack") {
        const icon = (
            <img
                className={classNames(styles.tabIcon, { [styles.tabIconRound]: round })}
                src={iconSrc}
                alt=""
                draggable={false}
            />
        );
        return { id, label, icon };
    }
    const Icon = kind === "favorites" ? FavouriteIcon : HistoryIcon;
    return { id, label, icon: <Icon aria-hidden />, glyph: true };
}

/**
 * The strip at the top of the sticker picker: favorites, recent, then each pack's icon, scrolling sideways when they
 * don't fit, and a button after them that stays in view. The selected tab follows the grid's scrolling.
 */
export function StickerPackStrip({
    tabs,
    selectedTab,
    onTabSelected,
    controlsId,
    endButton,
}: Readonly<StickerPackStripProps>): JSX.Element {
    return (
        <PickerTabStrip
            tabs={tabs.map(pickerTab)}
            selectedTab={selectedTab}
            onTabSelected={onTabSelected}
            controlsId={controlsId}
            ariaLabel={_t("telement|stickers|packs")}
            endButton={endButton}
        />
    );
}
