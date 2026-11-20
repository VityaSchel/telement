/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

declare module "vitest" {
    interface ProvidedContext {
        /**
         * Whether the committed linux story baselines can be compared against, so whether stories take screenshots.
         * Provided by vitest.config.ts.
         */
        canCompareScreenshots: boolean;
    }
}

export {};
