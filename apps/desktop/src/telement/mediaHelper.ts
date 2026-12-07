/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** What the web app asks the media helper to compress: a GIF to re-encode, or a still image to scale and re-encode. */
export type MediaKind = "gif" | "image";

/** A compressed file and what the helper says of it. */
export interface CompressedMedia {
    data: Uint8Array;
    mimetype: string;
    width: number;
    height: number;
}

const TIMEOUTS_MS: Record<MediaKind, number> = { gif: 120_000, image: 60_000 };
/** Larger files are sent as they are, rather than held in memory twice and sent over IPC. */
export const MAX_INPUT_BYTES = 200 * 1024 * 1024;
/** The helper's exit code for an input it leaves as it is, such as an animated PNG. */
const EXIT_UNSUPPORTED = 3;

export function isMediaKind(kind: unknown): kind is MediaKind {
    return kind === "gif" || kind === "image";
}

/** The helper's file name, which the build gives it in the app's resources. */
export function helperFileName(platform: NodeJS.Platform = process.platform): string {
    return platform === "win32" ? "telement-media.exe" : "telement-media";
}

/** The folder of `native/bin` that the build puts a target's helper in, by electron-builder's names. */
export function helperBinFolder(platform: NodeJS.Platform = process.platform, arch: string = process.arch): string {
    const system = platform === "darwin" ? "mac" : platform === "win32" ? "win" : "linux";
    return `${system}-${arch}`;
}

/**
 * Where the helper can be: in the resources of a packaged app, else where the build or cargo puts it in the
 * checkout, for running Desktop from its sources.
 */
export function helperCandidates(resourcesPath: string | undefined, isPackaged: boolean): string[] {
    const name = helperFileName();
    if (isPackaged) return resourcesPath ? [path.join(resourcesPath, name)] : [];
    const desktopDir = path.join(__dirname, "..", "..");
    return [
        path.join(desktopDir, "native", "bin", helperBinFolder(), name),
        path.join(desktopDir, "native", "telement-media", "target", "release", name),
    ];
}

export function findMediaHelper(resourcesPath: string | undefined, isPackaged: boolean): string | null {
    return helperCandidates(resourcesPath, isPackaged).find((candidate) => existsSync(candidate)) ?? null;
}

interface HelperOutput {
    width: number;
    height: number;
    mimetype: string;
}

function isHelperOutput(value: unknown): value is HelperOutput {
    const output = value as Partial<HelperOutput> | null;
    return (
        typeof output?.width === "number" && typeof output.height === "number" && typeof output.mimetype === "string"
    );
}

function runHelper(helper: string, args: string[], timeout: number): Promise<{ code: number; stdout: string }> {
    return new Promise((resolve) => {
        execFile(helper, args, { timeout, windowsHide: true, maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
            if (error) {
                const code = typeof error.code === "number" ? error.code : -1;
                if (code !== EXIT_UNSUPPORTED) {
                    console.warn(
                        `The media helper failed (${error.signal ?? code}): ${stderr.trim() || error.message}`,
                    );
                }
                resolve({ code, stdout });
            } else {
                resolve({ code: 0, stdout });
            }
        });
    });
}

/**
 * Compresses a file with the native media helper. Returns null when there is no helper, the file is something it
 * leaves as it is, or it fails, for the file to be sent as it is.
 */
export async function compressMedia(
    helper: string | null,
    kind: MediaKind,
    input: Uint8Array,
): Promise<CompressedMedia | null> {
    if (!helper || input.byteLength === 0 || input.byteLength > MAX_INPUT_BYTES) return null;

    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "telement-media-"));
    try {
        const inputPath = path.join(directory, "input");
        const outputPath = path.join(directory, "output");
        await fs.writeFile(inputPath, input);
        const { code, stdout } = await runHelper(helper, [kind, inputPath, outputPath], TIMEOUTS_MS[kind]);
        if (code !== 0) return null;

        let output: unknown;
        try {
            output = JSON.parse(stdout);
        } catch {
            output = undefined;
        }
        if (!isHelperOutput(output)) {
            console.warn("The media helper wrote something unexpected", stdout);
            return null;
        }
        const data = new Uint8Array(await fs.readFile(outputPath));
        return { data, mimetype: output.mimetype, width: output.width, height: output.height };
    } finally {
        await fs.rm(directory, { recursive: true, force: true });
    }
}
