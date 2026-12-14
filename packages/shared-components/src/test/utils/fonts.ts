/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { onTestFinished } from "vitest";
import interRegularUrl from "@fontsource/inter/files/inter-latin-400-normal.woff2?url";
import interMediumUrl from "@fontsource/inter/files/inter-latin-500-normal.woff2?url";

/**
 * Loads the app's Inter in a weight for the rest of the test, for text measured to the half pixel, rather than whatever
 * the system falls back to.
 */
export async function loadInter(weight: 400 | 500 = 400): Promise<void> {
    const url = weight === 500 ? interMediumUrl : interRegularUrl;
    const inter = await new FontFace("Inter", `url(${url})`, { weight: String(weight) }).load();
    document.fonts.add(inter);
    onTestFinished(() => {
        document.fonts.delete(inter);
    });
}
