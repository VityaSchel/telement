/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode } from "react";
import classNames from "classnames";

import rowStyles from "./SettingsRow.module.css";

/** Props for {@link SettingsRowList}. */
export interface SettingsRowListProps {
    /** The rows, one under another without gaps. */
    children?: ReactNode;
    /** Extra class name for the list. */
    className?: string;
}

/** Settings rows one under another, without the card's gaps. */
export function SettingsRowList({ children, className }: Readonly<SettingsRowListProps>): JSX.Element {
    return (
        <div className={classNames(rowStyles.list, className)} data-settings-row="">
            {children}
        </div>
    );
}
