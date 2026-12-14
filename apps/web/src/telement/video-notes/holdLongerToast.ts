/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { _t } from "../../languageHandler";
import { showShortToast } from "../toast/showShortToast";

/**
 * Says that the record button was let go before anything was recorded, in a toast at the bottom of the window that
 * goes away by itself. Letting go again while it shows keeps that one toast up for longer rather than adding another.
 */
export function showHoldLongerToast(): void {
    showShortToast(_t("telement|composer|hold_longer"), { key: "hold-longer" });
}
