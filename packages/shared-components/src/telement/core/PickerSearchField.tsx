/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useContext } from "react";

import { RovingTabIndexContext } from "../../core/roving";
import { SearchFieldView, type SearchFieldViewProps } from "./SearchFieldView";

export interface PickerSearchFieldProps extends SearchFieldViewProps {
    /** Whether an item is marked, which the field then names to screen readers while it keeps the focus. */
    showHighlight: boolean;
}

/**
 * A picker's search field inside its roving grid, which points `aria-activedescendant` at the item the arrows mark.
 */
export function PickerSearchField({ showHighlight, ...props }: Readonly<PickerSearchFieldProps>): JSX.Element {
    const { state } = useContext(RovingTabIndexContext);
    return <SearchFieldView {...props} aria-activedescendant={showHighlight ? state.activeNode?.id : undefined} />;
}
