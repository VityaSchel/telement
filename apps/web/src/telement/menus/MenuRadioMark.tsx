/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { RadioInput } from "@vector-im/compound-web";

const noop = (): void => {};

interface Props {
    className?: string;
    /** Whether the option is the chosen one. */
    checked: boolean;
}

/**
 * Compound's radio, marking the chosen option of a menu, as in Telement's other menus. It only shows the choice, which
 * the menu item makes, so screen readers and the keyboard skip it. Not read-only, which Compound draws gray.
 */
export function MenuRadioMark({ className, checked }: Props): JSX.Element {
    return <RadioInput className={className} aria-hidden={true} tabIndex={-1} checked={checked} onChange={noop} />;
}
