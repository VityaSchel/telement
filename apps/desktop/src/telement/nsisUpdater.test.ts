/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { updaters } = vi.hoisted(() => ({ updaters: [] as FakeNsisUpdater[] }));

class FakeNsisUpdater extends EventEmitter {
    public disableWebInstaller = false;
    public checkForUpdates = vi.fn(() => Promise.resolve(null));
    public quitAndInstall = vi.fn();

    public constructor(public readonly options: unknown) {
        super();
        updaters.push(this);
    }
}

vi.mock("electron-updater", () => ({ NsisUpdater: FakeNsisUpdater }));

const { isInstalledByNsis, NsisAutoUpdater } = await import("./nsisUpdater.js");

const BASE = "https://git.hloth.dev/valegram/telement/releases/download/latest/";

describe("NsisAutoUpdater", () => {
    let autoUpdater: InstanceType<typeof NsisAutoUpdater>;
    let updater: FakeNsisUpdater;

    beforeEach(() => {
        updaters.length = 0;
        autoUpdater = new NsisAutoUpdater();
        autoUpdater.setFeedURL({ url: BASE });
        updater = updaters[0];
    });

    it("reads the Windows feed of the latest release, with full installers only", () => {
        expect(updater.options).toEqual({ provider: "generic", url: BASE, channel: "telement-windows-x86_64" });
        expect(updater.disableWebInstaller).toBe(true);
        expect(autoUpdater.getFeedURL()).toBe(BASE);
    });

    it.each(["update-available", "update-not-available"])("passes on %s", (event) => {
        const listener = vi.fn();
        autoUpdater.on(event, listener);
        updater.emit(event, { version: "1.12.37-2" });
        expect(listener).toHaveBeenCalledWith();
    });

    it("passes on errors, which a failed check reports, without an unhandled rejection", async () => {
        const error = new Error("offline");
        updater.checkForUpdates.mockImplementation(() => {
            updater.emit("error", error);
            return Promise.reject(error);
        });
        const listener = vi.fn();
        autoUpdater.on("error", listener);
        autoUpdater.checkForUpdates();
        await Promise.resolve();
        expect(listener).toHaveBeenCalledWith(error);
    });

    // updater.ts takes the version for the release name, which the update toast shows and compares
    it("passes on a downloaded update as Electron's updater does", () => {
        const listener = vi.fn();
        autoUpdater.on("update-downloaded", listener);
        updater.emit("update-downloaded", {
            version: "1.12.37-2",
            releaseDate: "2026-12-10T10:00:00.000Z",
            releaseNotes: "- Custom emoji",
            downloadedFile: "C:\\installer.exe",
        });
        expect(listener).toHaveBeenCalledWith(
            {},
            "- Custom emoji",
            "1.12.37-2",
            new Date("2026-12-10T10:00:00.000Z"),
            BASE,
        );
    });

    it("joins release notes that come as a list, and has none for a release without", () => {
        const listener = vi.fn();
        autoUpdater.on("update-downloaded", listener);
        const event = { version: "1.12.37-2", releaseDate: "2026-12-10T10:00:00.000Z" };
        updater.emit("update-downloaded", {
            ...event,
            releaseNotes: [{ version: "1.12.37-2", note: "a" }, { note: "b" }],
        });
        updater.emit("update-downloaded", { ...event, releaseNotes: null });
        expect(listener.mock.calls.map((call) => call[1])).toEqual(["a\n\nb", ""]);
    });

    it("installs silently and starts the app again", () => {
        autoUpdater.quitAndInstall();
        expect(updater.quitAndInstall).toHaveBeenCalledWith(true, true);
    });
});

describe("isInstalledByNsis", () => {
    let dir: string;

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "telement-"));
    });

    afterEach(() => {
        fs.rmSync(dir, { recursive: true });
    });

    it("is true next to the uninstaller that the installer puts with the app", () => {
        fs.writeFileSync(path.join(dir, "Uninstall Telement.exe"), "");
        expect(isInstalledByNsis(path.join(dir, "Telement.exe"), "Telement")).toBe(true);
    });

    // An update would install a second copy of the app instead of updating the one unpacked from the zip
    it("is false for the app unpacked from the zip", () => {
        expect(isInstalledByNsis(path.join(dir, "Telement.exe"), "Telement")).toBe(false);
    });
});
