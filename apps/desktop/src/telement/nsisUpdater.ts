/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { NsisUpdater, type UpdateDownloadedEvent } from "electron-updater";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";

import { WINDOWS_CHANNEL } from "./updateFeed.js";

/**
 * Whether the app runs from where its installer put it, next to the uninstaller, rather than from the portable zip,
 * which an update by installer would turn into a second, installed copy.
 */
export function isInstalledByNsis(execPath: string, productName: string): boolean {
    return fs.existsSync(path.join(path.dirname(execPath), `Uninstall ${productName}.exe`));
}

function releaseNotesText(notes: UpdateDownloadedEvent["releaseNotes"]): string {
    if (typeof notes === "string") return notes;
    return (notes ?? []).map((note) => note.note ?? "").join("\n\n");
}

/**
 * Updates the installs of Telement's NSIS installer, which Electron's updater can't: it only knows Squirrel.Windows.
 * It does so with electron-updater, behind the part of Electron's updater that `updater.ts` uses, with the same events.
 */
export class NsisAutoUpdater extends EventEmitter implements Electron.AutoUpdater {
    private updater?: NsisUpdater;
    private feedUrl = "";

    public setFeedURL({ url }: Electron.FeedURLOptions): void {
        this.feedUrl = url;
        const updater = new NsisUpdater({ provider: "generic", url, channel: WINDOWS_CHANNEL });
        updater.disableWebInstaller = true;
        updater.on("update-available", () => this.emit("update-available"));
        updater.on("update-not-available", () => this.emit("update-not-available"));
        updater.on("error", (error: Error) => this.emit("error", error));
        updater.on("update-downloaded", (info: UpdateDownloadedEvent) => {
            const releaseDate = new Date(info.releaseDate);
            this.emit("update-downloaded", {}, releaseNotesText(info.releaseNotes), info.version, releaseDate, url);
        });
        this.updater = updater;
    }

    public getFeedURL(): string {
        return this.feedUrl;
    }

    public checkForUpdates(): void {
        // A failed check also emits "error", which is what the caller listens for
        this.updater?.checkForUpdates().catch(() => {});
    }

    public quitAndInstall(): void {
        // Silently, and starting the app again once installed, as Electron's updater does
        this.updater?.quitAndInstall(true, true);
    }
}
