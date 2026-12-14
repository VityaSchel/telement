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

/** Whether the web app asked for a kind the helper compresses. */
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

/** The checkout's `native/bin`, where the build puts each target's helper in its {@link helperBinFolder}. */
export const NATIVE_BIN_DIR = path.join(__dirname, "..", "..", "native", "bin");

/**
 * Where the helper can be: in the resources of a packaged app, else where the build or cargo puts it in the
 * checkout, for running Desktop from its sources.
 */
export function helperCandidates(resourcesPath: string | undefined, isPackaged: boolean): string[] {
    const name = helperFileName();
    if (isPackaged) return resourcesPath ? [path.join(resourcesPath, name)] : [];
    const desktopDir = path.join(__dirname, "..", "..");
    return [
        path.join(NATIVE_BIN_DIR, helperBinFolder(), name),
        path.join(desktopDir, "native", "telement-media", "target", "release", name),
    ];
}

/** The helper's path, or null when this build or checkout has none. */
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
        await fs.writeFile(inputPath, input);
        return await runToFile(helper, kind, inputPath, directory, TIMEOUTS_MS[kind]);
    } finally {
        await fs.rm(directory, { recursive: true, force: true });
    }
}

/** Runs a command of the helper on a file, writing its output in the directory, and reads what it made. */
async function runToFile(
    helper: string,
    command: MediaKind | "frames",
    inputPath: string,
    directory: string,
    timeout: number,
): Promise<CompressedMedia | null> {
    const outputPath = path.join(directory, "output");
    const { code, stdout } = await runHelper(helper, [command, inputPath, outputPath], timeout);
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
}

/** The start of a raw frames file, which the helper's `frames` command reads (`native/telement-media/src/frames.rs`). */
const FRAMES_MAGIC = [0x54, 0x4d, 0x46, 0x31]; // "TMF1"
/** A frame's record: how long it shows in seconds, a little-endian f64, then its RGBA pixels. */
const FRAME_DURATION_BYTES = 8;
/** The most raw frames kept on disk for one GIF: about 40 seconds of 480 × 270 at 30 frames a second. */
export const MAX_FRAMES_BYTES = 640 * 1024 * 1024;
/** The largest width or height the helper accepts, a check on what the web app sends, which scales to far less. */
export const MAX_FRAME_SIDE = 4096;
const FRAMES_TIMEOUT_MS = 180_000;
/** A session the web app stops feeding, as when its window closes, is dropped after this. */
const FRAMES_IDLE_MS = 120_000;

interface FramesSession {
    directory: string;
    handle: fs.FileHandle;
    recordLength: number;
    bytes: number;
    idle: NodeJS.Timeout;
    /** Appends run one after another in the order they came. */
    queue: Promise<unknown>;
}

/**
 * Raw frames that the web app decodes from a video and sends in parts, written to a temporary file for the helper to
 * make a GIF of, so that neither the web app nor this process holds them all at once.
 */
export class FrameSessions {
    private readonly sessions = new Map<string, FramesSession>();
    private nextId = 0;
    private readonly getHelper: () => string | null;
    private readonly maxBytes: number;

    // Plain fields rather than parameter properties: the build scripts load this file with Node's type stripping
    public constructor(getHelper: () => string | null, maxBytes = MAX_FRAMES_BYTES) {
        this.getHelper = getHelper;
        this.maxBytes = maxBytes;
    }

    /** Starts a GIF of frames of this size, returning its session's ID, or null when there is no helper. */
    public async begin(width: unknown, height: unknown): Promise<string | null> {
        if (!this.getHelper()) return null;
        if (!isFrameSide(width) || !isFrameSide(height)) throw new Error("Expected the frames' width and height");
        const directory = await fs.mkdtemp(path.join(os.tmpdir(), "telement-frames-"));
        let handle: fs.FileHandle | undefined;
        try {
            handle = await fs.open(path.join(directory, "input"), "w");
            const header = new Uint8Array(12);
            header.set(FRAMES_MAGIC);
            const view = new DataView(header.buffer);
            view.setUint32(4, width, true);
            view.setUint32(8, height, true);
            await handle.write(header);
        } catch (e) {
            await handle?.close().catch(() => {});
            await fs.rm(directory, { recursive: true, force: true });
            throw e;
        }
        const id = `frames-${++this.nextId}`;
        this.sessions.set(id, {
            directory,
            handle,
            recordLength: FRAME_DURATION_BYTES + width * height * 4,
            bytes: 0,
            idle: this.idleTimer(id),
            queue: Promise.resolve(),
        });
        return id;
    }

    /**
     * Appends whole frame records. Returns false, and drops the session, when they aren't whole records or would make
     * the frames larger than {@link MAX_FRAMES_BYTES}.
     */
    public append(id: unknown, records: unknown): Promise<boolean> {
        if (typeof id !== "string") return Promise.resolve(false);
        const session = this.sessions.get(id);
        if (!session || !(records instanceof Uint8Array)) return Promise.resolve(false);
        const appended = session.queue.then(async () => {
            if (records.byteLength === 0 || records.byteLength % session.recordLength !== 0) return false;
            if (session.bytes + records.byteLength > this.maxBytes) return false;
            session.bytes += records.byteLength;
            await session.handle.write(records);
            return true;
        });
        session.queue = appended.catch(() => false);
        return appended.then(
            async (ok) => {
                if (ok) {
                    session.idle.refresh();
                    return true;
                }
                await this.cancel(id);
                return false;
            },
            async (e) => {
                console.warn("Couldn't write frames for the media helper", e);
                await this.cancel(id);
                return false;
            },
        );
    }

    /** Makes a GIF of the session's frames with the helper and ends the session. Null when it fails. */
    public async finish(id: unknown): Promise<CompressedMedia | null> {
        if (typeof id !== "string") return null;
        const session = this.sessions.get(id);
        if (!session) return null;
        this.remove(id, session);
        try {
            await session.queue;
            await session.handle.close();
            const helper = this.getHelper();
            if (!helper || session.bytes === 0) return null;
            return await runToFile(
                helper,
                "frames",
                path.join(session.directory, "input"),
                session.directory,
                FRAMES_TIMEOUT_MS,
            );
        } finally {
            await fs.rm(session.directory, { recursive: true, force: true });
        }
    }

    /** Ends a session without a GIF. */
    public async cancel(id: unknown): Promise<void> {
        if (typeof id !== "string") return;
        const session = this.sessions.get(id);
        if (!session) return;
        this.remove(id, session);
        await session.queue;
        await session.handle.close().catch(() => {});
        await fs.rm(session.directory, { recursive: true, force: true });
    }

    /** How many sessions are open, for tests. */
    public get size(): number {
        return this.sessions.size;
    }

    private idleTimer(id: string): NodeJS.Timeout {
        const timer = setTimeout(() => void this.cancel(id), FRAMES_IDLE_MS);
        timer.unref();
        return timer;
    }

    private remove(id: string, session: FramesSession): void {
        this.sessions.delete(id);
        clearTimeout(session.idle);
    }
}

function isFrameSide(value: unknown): value is number {
    return Number.isSafeInteger(value) && (value as number) > 0 && (value as number) <= MAX_FRAME_SIDE;
}
