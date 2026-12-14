/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ButtonHTMLAttributes, type JSX, type Ref } from "react";
import classNames from "classnames";
import { SearchIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import styles from "./SearchFieldView.module.css";

export interface SearchFieldButtonViewProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "children"> {
    /**
     * Ref to the button.
     */
    ref?: Ref<HTMLButtonElement>;
}

/**
 * A button that looks like a resting {@link SearchFieldView}, drawn as a 36px circle around the magnifier, for
 * Settings' search, which expands into the field. It has no text, so name it with a tooltip or aria-label.
 *
 * @example
 * ```tsx
 * <Tooltip label="Search settings">
 *     <SearchFieldButtonView aria-expanded={false} onClick={expand} />
 * </Tooltip>
 * ```
 */
export function SearchFieldButtonView({
    className,
    ...buttonProps
}: Readonly<SearchFieldButtonViewProps>): JSX.Element {
    return (
        <button type="button" className={classNames(styles.field, styles.button, className)} {...buttonProps}>
            <span className={styles.decoration}>
                <SearchIcon className={styles.icon} aria-hidden />
            </span>
        </button>
    );
}
