/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** The update channel of Windows installs up to 1.12.37-1, which names the file their feed is in (`<channel>.yml`). */
export const WINDOWS_CHANNEL = "telement-windows-x86_64";

/** The architecture as release file names spell it: Node's `x64` is `x86_64`. */
function releaseArch(arch: string): "arm64" | "x86_64" | null {
    if (arch === "arm64") return "arm64";
    if (arch === "x64") return "x86_64";
    return null;
}

/** The name of the asset that tells Mac installs up to 1.12.37-1 of an architecture which version is the latest. */
export function macFeedAsset(arch: "arm64" | "x86_64"): string {
    return `telement-macos-${arch}.json`;
}

/** The name of the release asset that tells Windows installs up to 1.12.37-1 which version is the latest. */
export const WINDOWS_FEED_ASSET = `${WINDOWS_CHANNEL}.yml`;

/**
 * Where installs up to 1.12.37-1 find their updates under the latest release's downloads: a JSON feed per Mac
 * architecture (Squirrel.Mac), the directory on Windows (electron-updater reads {@link WINDOWS_FEED_ASSET}). Linux
 * updates through apt, so has none.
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

/** The release file that updates an app on this platform and architecture, or null where updates come otherwise. */
export function updateFileName(version: string, platform: string, arch: string): string | null {
    if (platform === "darwin" && arch === "arm64") return `telement-v${version}-macos-arm64.zip`;
    if (platform === "darwin" && arch === "x64") return `telement-v${version}-macos-x86_64.zip`;
    if (platform === "win32" && arch === "x64") return `telement-v${version}-windows-x86_64-setup.exe`;
    return null;
}
