/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { updateFeedUrl, updateFileName, WINDOWS_FEED_ASSET } from "./updateFeed.js";

/** The feed base built into installs up to 1.12.37-1, the repository's address before it moved. */
const BASE = "https://git.hloth.dev/valegram/telement/releases/download/latest/";

describe("updateFeedUrl", () => {
    it.each([
        ["arm64", "telement-macos-arm64.json"],
        ["x64", "telement-macos-x86_64.json"],
    ])("gives a Mac on %s the JSON feed of its architecture", (arch, asset) => {
        expect(updateFeedUrl(BASE, "darwin", arch)).toEqual({ url: `${BASE}${asset}`, serverType: "json" });
    });

    it("gives Windows the directory, where electron-updater reads its YAML feed", () => {
        expect(updateFeedUrl(BASE, "win32", "x64")).toEqual({ url: BASE });
        expect(WINDOWS_FEED_ASSET).toBe("telement-windows-x86_64.yml");
    });

    it("adds the slash that a base URL without one lacks", () => {
        expect(updateFeedUrl(BASE.slice(0, -1), "darwin", "arm64")?.url).toBe(`${BASE}telement-macos-arm64.json`);
    });

    // Linux updates through apt, and no release has an app for these
    it.each([
        ["linux", "x64"],
        ["win32", "arm64"],
        ["win32", "ia32"],
        ["darwin", "ia32"],
    ])("has no feed on %s %s", (platform, arch) => {
        expect(updateFeedUrl(BASE, platform, arch)).toBeNull();
    });
});

describe("updateFileName", () => {
    it.each([
        ["darwin", "arm64", "telement-v1.12.38-1-macos-arm64.zip"],
        ["darwin", "x64", "telement-v1.12.38-1-macos-x86_64.zip"],
        ["win32", "x64", "telement-v1.12.38-1-windows-x86_64-setup.exe"],
        ["win32", "arm64", null],
        ["linux", "x64", null],
    ])("updates %s on %s with %s", (platform, arch, name) => {
        expect(updateFileName("1.12.38-1", platform, arch)).toBe(name);
    });
});
