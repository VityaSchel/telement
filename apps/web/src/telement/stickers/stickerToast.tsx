/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";

import NonUrgentToastStore from "../../stores/NonUrgentToastStore";

/** How long a toast stays, as long as Telegram's. */
export const STICKER_TOAST_DURATION_MS = 3000;

/**
 * Tells the user that a sticker action was done, such as a sticker added to the favorites or a pack removed, in a short
 * toast at the bottom of the window that goes away by itself.
 */
export function showStickerToast(text: string): void {
    const StickerToast = (): JSX.Element => <>{text}</>;
    const toast = NonUrgentToastStore.instance.addToast(StickerToast);
    window.setTimeout(() => NonUrgentToastStore.instance.removeToast(toast), STICKER_TOAST_DURATION_MS);
}
