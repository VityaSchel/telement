/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/*
 * Takes VCRUNTIME140.dll out of Microsoft's Visual C++ Redistributable into native/bin/win-x64, where packaging takes it
 * from. The search module (seshat) needs it, and a clean Windows doesn't have it. It isn't in the repository, as
 * Microsoft lets it be shared only as a part of the app.
 * Usage: node windowsRuntime.ts
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { helperBinFolder, NATIVE_BIN_DIR } from "../src/telement/mediaHelper.ts";

/** Visual C++ Redistributable 14.44.35211, which Microsoft keeps under its checksum. */
const PACKAGE_SHA256 = "cc0ff0eb1dc3f5188ae6300faef32bf5beeba4bdd6e8e445a9184072096b713b";
const PACKAGE_URL = `https://download.visualstudio.microsoft.com/download/pr/3d45ef10-4d79-4d96-ba6f-3b0615ee9602/${PACKAGE_SHA256.toUpperCase()}/VC_redist.x64.exe`;
/** The cabinet with the x64 files, in the last of the cabinets that follow the installer's program. */
const X64_CABINET = "a12";
const DLL_IN_CABINET = "vcruntime140.dll_amd64";
const DLL_SHA256 = "d5e4d9a3e835fa679450145d6a7d94e36573a509317111904d9b3712c30d9066";

export const WINDOWS_RUNTIME_FILE = "vcruntime140.dll";

/** Where the runtime is in a folder of the media helper's builds, by default native/bin. */
export function windowsRuntimePath(binDir = NATIVE_BIN_DIR): string {
    return path.join(binDir, helperBinFolder("win32", "x64"), WINDOWS_RUNTIME_FILE);
}

/** The start of a cabinet file: its signature and four reserved zeros. Its size follows. */
const CABINET_START = Buffer.from("MSCF\0\0\0\0", "latin1");

/** The last cabinet file appended to a program. */
export function lastCabinet(program: Buffer): Buffer {
    const start = program.lastIndexOf(CABINET_START);
    if (start === -1) throw new Error("No cabinet file in the program");
    return program.subarray(start, start + program.readUInt32LE(start + CABINET_START.length));
}

function checkSha256(data: Buffer, expected: string, what: string): void {
    const actual = createHash("sha256").update(data).digest("hex");
    if (actual !== expected) throw new Error(`${what} has the SHA-256 ${actual}, not ${expected}`);
}

/** Takes a file out of a cabinet with the system's tar: bsdtar, as macOS has, reads them. */
function readFromCabinet(cabinet: string, file: string): Buffer {
    return execFileSync("tar", ["-xOf", cabinet, file], { maxBuffer: 64 * 1024 * 1024 });
}

async function main(): Promise<void> {
    const output = windowsRuntimePath();
    if (fs.existsSync(output)) {
        checkSha256(fs.readFileSync(output), DLL_SHA256, output);
        return;
    }

    console.log(`Downloading ${PACKAGE_URL}`);
    const response = await fetch(PACKAGE_URL);
    if (!response.ok) throw new Error(`${PACKAGE_URL} answered ${response.status}`);
    const program = Buffer.from(await response.arrayBuffer());
    checkSha256(program, PACKAGE_SHA256, PACKAGE_URL);

    const temporaryDir = fs.mkdtempSync(path.join(os.tmpdir(), "windows-runtime-"));
    try {
        const cabinet = path.join(temporaryDir, "packages.cab");
        fs.writeFileSync(cabinet, lastCabinet(program));
        const x64Cabinet = path.join(temporaryDir, "x64.cab");
        fs.writeFileSync(x64Cabinet, readFromCabinet(cabinet, X64_CABINET));
        const dll = readFromCabinet(x64Cabinet, DLL_IN_CABINET);
        checkSha256(dll, DLL_SHA256, DLL_IN_CABINET);
        fs.mkdirSync(path.dirname(output), { recursive: true });
        fs.writeFileSync(output, dll);
        console.log(`Wrote ${output}`);
    } finally {
        fs.rmSync(temporaryDir, { recursive: true });
    }
}

// Run as a script, not imported by packaging.ts, which `node --eval` also loads, leaving argv[1] unset
if (process.argv[1] && fs.realpathSync(process.argv[1]) === import.meta.filename) {
    main().catch((error) => {
        console.error(error);
        process.exitCode = 1;
    });
}
