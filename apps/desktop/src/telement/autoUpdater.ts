/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { app, autoUpdater as electronAutoUpdater } from "electron";
import path from "node:path";

import { ForgejoUpdater, helperVerifier } from "./forgejoUpdater.js";
import { findMediaHelper } from "./mediaHelper.js";
import { UPDATE_PUBLIC_KEY } from "./updateKey.js";

function forgejoUpdater(): ForgejoUpdater {
    return new ForgejoUpdater({
        currentVersion: app.getVersion(),
        platform: process.platform,
        arch: process.arch,
        downloadDir: () => path.join(app.getPath("userData"), "Updates"),
        verify: () => {
            const helper = findMediaHelper(process.resourcesPath, app.isPackaged);
            return helper ? helperVerifier(helper, UPDATE_PUBLIC_KEY) : null;
        },
        squirrel: process.platform === "darwin" ? electronAutoUpdater : undefined,
        quit: () => app.quit(),
    });
}

/**
 * The updater of this platform: Telement's on macOS and Windows, which installs only releases signed with its key (see
 * {@link ForgejoUpdater}); Electron's on Linux, where it is never started, as apt updates the app.
 */
export const autoUpdater: Electron.AutoUpdater = process.platform === "linux" ? electronAutoUpdater : forgejoUpdater();
