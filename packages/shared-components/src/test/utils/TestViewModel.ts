/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// The test utilities' own act, which the views' tests render with
// eslint-disable-next-line no-restricted-imports
import { act } from "@testing-library/react";

import { BaseViewModel } from "../../core/viewmodel/BaseViewModel";

/**
 * A view model for a view's tests, whose snapshot a test changes as the app's view model would. A test adds the view's
 * actions as mocks, in a subclass or with `Object.assign`.
 */
export class TestViewModel<S> extends BaseViewModel<S, undefined> {
    public constructor(snapshot: S) {
        super(undefined, snapshot);
    }

    /** Changes the snapshot, rendering the view again when anything changed. */
    public update(changes: Partial<S>): void {
        act(() => this.snapshot.merge(changes));
    }
}
