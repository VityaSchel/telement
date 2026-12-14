/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// The test utilities' own act, which the views' tests render with
// eslint-disable-next-line no-restricted-imports
import { act } from "@testing-library/react";

/** Dispatches a drag event as the browser does, with a real DataTransfer that keeps what the drag set. */
export function drag(type: string, target: Element, transfer: DataTransfer, init: MouseEventInit = {}): void {
    act(() => {
        target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer, ...init }));
    });
}
