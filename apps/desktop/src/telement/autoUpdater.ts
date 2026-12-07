/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { autoUpdater as electronAutoUpdater } from "electron";

import { NsisAutoUpdater } from "./nsisUpdater.js";

/**
 * The updater of this platform: Electron's, except on Windows, where Telement's NSIS installer needs electron-updater.
 */
export const autoUpdater: Electron.AutoUpdater =
    process.platform === "win32" ? new NsisAutoUpdater() : electronAutoUpdater;
