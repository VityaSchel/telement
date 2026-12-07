/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useSyncExternalStore } from "react";

import NonUrgentToastStore from "../../stores/NonUrgentToastStore";

/** A toast whose text changes, as an import goes on. */
export interface ProgressToast {
    update(text: string): void;
    close(): void;
}

/**
 * Shows a toast at the bottom of the window that stays until closed, its text replaced as work goes on.
 */
export function showProgressToast(text: string): ProgressToast {
    let current = text;
    const listeners = new Set<() => void>();
    const subscribe = (listener: () => void): (() => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
    };
    const ProgressToastText = (): JSX.Element => {
        const shown = useSyncExternalStore(subscribe, () => current);
        return <span role="status">{shown}</span>;
    };
    const toast = NonUrgentToastStore.instance.addToast(ProgressToastText);
    return {
        update(next: string): void {
            current = next;
            for (const listener of listeners) listener();
        },
        close(): void {
            NonUrgentToastStore.instance.removeToast(toast);
        },
    };
}
