/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Builds telement-media, the native helper that compresses media, for the targets Telement Desktop is released for, into
 * native/bin/<os>-<arch>, where packaging takes it from. Windows and Linux builds are cross-compiled with
 * cargo-zigbuild, which needs zig.
 * Usage: node native.ts [mac-arm64] [mac-x64] [win-x64] [linux-x64]   (all of them without arguments)
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { helperFileName } from "../src/telement/mediaHelper.ts";

interface Target {
    triple: string;
    platform: NodeJS.Platform;
    /** cargo's subcommand: zigbuild links for another system with zig. */
    cargo: "build" | "zigbuild";
}

/** By electron-builder's names for a platform and architecture. Linux takes musl, whose binary runs on any distribution. */
export const TARGETS: Record<string, Target> = {
    "mac-arm64": { triple: "aarch64-apple-darwin", platform: "darwin", cargo: "build" },
    "mac-x64": { triple: "x86_64-apple-darwin", platform: "darwin", cargo: "build" },
    "win-x64": { triple: "x86_64-pc-windows-gnu", platform: "win32", cargo: "zigbuild" },
    "linux-x64": { triple: "x86_64-unknown-linux-musl", platform: "linux", cargo: "zigbuild" },
};

const desktopDir = path.join(import.meta.dirname, "..");
const CRATE_DIR = path.join(desktopDir, "native", "telement-media");
const BIN_DIR = path.join(desktopDir, "native", "bin");

/** Where a target's build of the helper goes for packaging. */
function builtHelperPath(folder: string): string {
    return path.join(BIN_DIR, folder, helperFileName(TARGETS[folder].platform));
}

function build(folder: string): void {
    const { triple, platform, cargo } = TARGETS[folder];
    const args = [cargo, "--release", "--locked", "--target", triple];
    console.log(`Building telement-media for ${folder} (${triple})`);
    execFileSync("cargo", args, {
        cwd: CRATE_DIR,
        stdio: "inherit",
        // Electron needs macOS 12
        env: { ...process.env, MACOSX_DEPLOYMENT_TARGET: "12.0" },
    });
    const built = path.join(CRATE_DIR, "target", triple, "release", helperFileName(platform));
    fs.mkdirSync(path.dirname(builtHelperPath(folder)), { recursive: true });
    fs.copyFileSync(built, builtHelperPath(folder));
    fs.chmodSync(builtHelperPath(folder), 0o755);
}

// Whether this is run, rather than imported
if (fs.realpathSync(process.argv[1]) === import.meta.filename) {
    const folders = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(TARGETS);
    const unknown = folders.filter((folder) => !(folder in TARGETS));
    if (unknown.length) {
        console.error(`Unknown targets: ${unknown.join(", ")}. Known: ${Object.keys(TARGETS).join(", ")}`);
        process.exitCode = 1;
    } else {
        folders.forEach(build);
    }
}
