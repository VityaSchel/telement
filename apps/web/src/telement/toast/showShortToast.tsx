/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";

import NonUrgentToastStore, { type ToastReference } from "../../stores/NonUrgentToastStore";

/** How long a short toast stays, as long as Telegram's. */
export const SHORT_TOAST_DURATION_MS = 3000;

/** The toasts shown with a key, while they are up. */
const keyed = new Map<string, { toast: ToastReference; timer: number }>();

/**
 * Tells the user that something was done or failed, such as a sticker added to the favorites or a GIF that couldn't be
 * sent, in a short toast at the bottom of the window that goes away by itself. A toast with a key is shown once:
 * showing it again while it is up keeps it up for longer rather than adding another.
 */
export function showShortToast(text: string, { key }: { key?: string } = {}): void {
    const shown = key === undefined ? undefined : keyed.get(key);
    if (shown) window.clearTimeout(shown.timer);
    const ShortToast = (): JSX.Element => <>{text}</>;
    const toast = shown?.toast ?? NonUrgentToastStore.instance.addToast(ShortToast);
    const timer = window.setTimeout(() => {
        NonUrgentToastStore.instance.removeToast(toast);
        if (key !== undefined) keyed.delete(key);
    }, SHORT_TOAST_DURATION_MS);
    if (key !== undefined) keyed.set(key, { toast, timer });
}
