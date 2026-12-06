/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";

import NonUrgentToastStore, { type ToastReference } from "../../stores/NonUrgentToastStore";
import { _t } from "../../languageHandler";
import { STICKER_TOAST_DURATION_MS } from "../stickers/stickerToast";

let shown: { toast: ToastReference; timer: number } | null = null;

function HoldLongerToast(): JSX.Element {
    return <>{_t("telement|composer|hold_longer")}</>;
}

/**
 * Says that the record button was let go before anything was recorded, in a toast at the bottom of the window that
 * goes away by itself. Letting go again while it shows keeps that one toast up for longer rather than adding another.
 */
export function showHoldLongerToast(): void {
    if (shown) window.clearTimeout(shown.timer);
    const toast = shown?.toast ?? NonUrgentToastStore.instance.addToast(HoldLongerToast);
    const timer = window.setTimeout(() => {
        NonUrgentToastStore.instance.removeToast(toast);
        shown = null;
    }, STICKER_TOAST_DURATION_MS);
    shown = { toast, timer };
}
