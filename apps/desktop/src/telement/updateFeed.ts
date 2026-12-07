/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** The update channel of Windows installs, which names the file their feed is in (`<channel>.yml`). */
export const WINDOWS_CHANNEL = "telement-windows-x86_64";

/** The architecture as release file names spell it: Node's `x64` is `x86_64`. */
function releaseArch(arch: string): "arm64" | "x86_64" | null {
    if (arch === "arm64") return "arm64";
    if (arch === "x64") return "x86_64";
    return null;
}

/** The name of the release asset that tells Macs of an architecture which version is the latest. */
export function macFeedAsset(arch: "arm64" | "x86_64"): string {
    return `telement-macos-${arch}.json`;
}

/** The name of the release asset that tells Windows installs which version is the latest. */
export const WINDOWS_FEED_ASSET = `${WINDOWS_CHANNEL}.yml`;

/**
 * Where an app on this platform and architecture finds its updates, under `update_base_url`, which points at the assets
 * of the latest release. Macs read a JSON feed of their architecture with Electron's updater; Windows reads the
 * directory, where electron-updater looks for {@link WINDOWS_FEED_ASSET}. Linux updates through apt, so has none.
 */
export function updateFeedUrl(
    baseUrl: string,
    platform: string,
    arch: string,
): { url: string; serverType?: "json" } | null {
    const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
    const name = releaseArch(arch);
    if (platform === "darwin" && name) return { url: `${base}${macFeedAsset(name)}`, serverType: "json" };
    if (platform === "win32" && name === "x86_64") return { url: base };
    return null;
}
