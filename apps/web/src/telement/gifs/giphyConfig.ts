/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import SdkConfig from "../../SdkConfig";

/**
 * The GIPHY API key that GIF search uses, from `giphy.api_key` in the config, or undefined when this build or
 * deployment has none, as forks and contributors' builds don't: Telement's own key stays out of git.
 */
export function giphyApiKey(): string | undefined {
    const key = SdkConfig.getObject("giphy")?.get("api_key");
    return typeof key === "string" && key.trim() ? key.trim() : undefined;
}
