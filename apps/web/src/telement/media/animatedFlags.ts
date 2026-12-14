/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { ImageInfo } from "matrix-js-sdk/src/types";

/**
 * Whether an image's info says it moves, by either flag: Element reads only MSC4230's, and mautrix, gomuks and ruma
 * only the stable one (spec v1.18). Undefined when neither says.
 */
export function readAnimatedFlag(info: ImageInfo): boolean | undefined {
    return info.is_animated ?? info["org.matrix.msc4230.is_animated"];
}

/**
 * Both flags (see {@link readAnimatedFlag}) for the info of an image Telement sends, so that every client reads them.
 */
export function animatedFlags(animated: boolean): Pick<ImageInfo, "is_animated" | "org.matrix.msc4230.is_animated"> {
    return { "is_animated": animated, "org.matrix.msc4230.is_animated": animated };
}
