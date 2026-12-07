/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, describe, expect, it, vi } from "vitest";

const { electronAutoUpdater } = vi.hoisted(() => ({ electronAutoUpdater: { getFeedURL: () => "" } }));
vi.mock("electron", () => ({ autoUpdater: electronAutoUpdater }));

const platform = process.platform;

async function updaterOn(name: NodeJS.Platform): Promise<object> {
    Object.defineProperty(process, "platform", { value: name });
    vi.resetModules();
    return (await import("./autoUpdater.js")).autoUpdater;
}

describe("autoUpdater", () => {
    afterEach(() => {
        Object.defineProperty(process, "platform", { value: platform });
    });

    it.each(["darwin", "linux"] as const)("is Electron's on %s", async (name) => {
        expect(await updaterOn(name)).toBe(electronAutoUpdater);
    });

    it("is electron-updater's on Windows, where the NSIS installer installed the app", async () => {
        const { NsisAutoUpdater } = await import("./nsisUpdater.js");
        expect((await updaterOn("win32")).constructor.name).toBe(NsisAutoUpdater.name);
    });
});
