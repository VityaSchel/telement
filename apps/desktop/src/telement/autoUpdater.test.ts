/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

const { electronAutoUpdater } = vi.hoisted(() => ({ electronAutoUpdater: { getFeedURL: () => "" } }));
vi.mock("electron", () => ({
    app: { getVersion: () => "1.12.37-1", getPath: () => "/tmp", isPackaged: false, quit: vi.fn() },
    autoUpdater: electronAutoUpdater,
}));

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

    it.each(["darwin", "win32"] as const)(
        "is Telement's on %s, which checks the signature of what it installs",
        async (name) => {
            const { ForgejoUpdater } = await import("./forgejoUpdater.js");
            expect((await updaterOn(name)).constructor.name).toBe(ForgejoUpdater.name);
        },
    );

    it("is Electron's on Linux, where apt updates the app", async () => {
        expect(await updaterOn("linux")).toBe(electronAutoUpdater);
    });

    it("trusts the public key whose file the release script checks signatures against", async () => {
        const { UPDATE_PUBLIC_KEY } = await import("./updateKey.js");
        const desktopDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
        const file = fs.readFileSync(path.join(desktopDir, "telement", "release", "minisign.pub"), "utf8");
        expect(file.split("\n")[1]).toBe(UPDATE_PUBLIC_KEY);
    });
});
