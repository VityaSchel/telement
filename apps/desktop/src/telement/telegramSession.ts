/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { rmSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";

/** The app's own credentials for Telegram's API, from my.telegram.org, which builds take from config.local.json. */
export interface TelegramCredentials {
    apiId: number;
    apiHash: string;
}

/** What the web app gets from the helper: the helper's events, without the paths of the files it downloaded. */
export type TelegramEvent = { event: string } & Record<string, unknown>;

/** Whether this build can import from a Telegram account. */
export type TelegramAvailability = "available" | "noHelper" | "notConfigured";

/** The helper's own logout takes up to 10 seconds; after this it is stopped anyway. */
const END_TIMEOUT_MS = 12_000;

/** Reads `telegram_api_id` and `telegram_api_hash` from the app's config. */
export function telegramCredentials(config: unknown): TelegramCredentials | null {
    if (!config || typeof config !== "object") return null;
    const { telegram_api_id: rawId, telegram_api_hash: apiHash } = config as Record<string, unknown>;
    const apiId = typeof rawId === "string" ? Number(rawId) : rawId;
    if (typeof apiId !== "number" || !Number.isSafeInteger(apiId) || apiId <= 0) return null;
    if (typeof apiHash !== "string" || !/^[0-9a-f]{32}$/i.test(apiHash)) return null;
    return { apiId, apiHash };
}

const ID = /^-?\d{1,20}$/;
const MAX_IDS = 5000;

function isIds(value: unknown): value is string[] {
    return (
        Array.isArray(value) && value.length <= MAX_IDS && value.every((id) => typeof id === "string" && ID.test(id))
    );
}

function isText(value: unknown, max: number): value is string {
    return typeof value === "string" && value.length > 0 && value.length <= max;
}

/**
 * The command the web app may send, checked field by field, or null. `start` and `logout` are the bridge's own: it
 * adds the credentials and the folder, and logs out when the session ends.
 */
export function toCommand(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== "object") return null;
    const command = value as Record<string, unknown>;
    switch (command.cmd) {
        case "phone":
            return isText(command.phone, 32) ? { cmd: "phone", phone: command.phone } : null;
        case "code":
            return isText(command.code, 16) ? { cmd: "code", code: command.code } : null;
        case "password":
            return isText(command.password, 1024) ? { cmd: "password", password: command.password } : null;
        case "thumbs":
        case "download":
            return isIds(command.ids) ? { cmd: command.cmd, ids: command.ids } : null;
        case "qr":
        case "library":
        case "cancel":
            return { cmd: command.cmd };
        default:
            return null;
    }
}

/**
 * One run of the helper's `telegram` command, signed in to the user's account in memory. Files it downloads stay in a
 * folder of its own until the web app takes them or the session ends.
 */
export class TelegramSession {
    private readonly files = new Map<string, string>();
    private readonly thumbs = new Map<string, string>();
    private readonly exited: Promise<void>;
    private ended = false;

    private constructor(
        private readonly child: ChildProcessWithoutNullStreams,
        private readonly dir: string,
        private readonly emit: (event: TelegramEvent) => void,
    ) {
        this.exited = new Promise((resolve) => child.once("exit", () => resolve()));
        child.once("exit", (code, signal) => {
            if (!this.ended) this.emit({ event: "exited", code, signal });
        });
        child.stderr.resume();
        readline.createInterface({ input: child.stdout }).on("line", (line) => this.onLine(line));
    }

    public static async start(
        helper: string,
        credentials: TelegramCredentials,
        appVersion: string,
        langCode: string,
        emit: (event: TelegramEvent) => void,
    ): Promise<TelegramSession> {
        const dir = await fs.mkdtemp(path.join(os.tmpdir(), "telement-telegram-"));
        const child = spawn(helper, ["telegram"], { stdio: "pipe", windowsHide: true });
        child.once("error", () => {});
        const session = new TelegramSession(child, dir, emit);
        session.write({
            cmd: "start",
            apiId: credentials.apiId,
            apiHash: credentials.apiHash,
            dir,
            appVersion,
            langCode,
        });
        return session;
    }

    public send(command: Record<string, unknown>): boolean {
        if (this.ended) return false;
        return this.write(command);
    }

    /** Reads a downloaded file or preview once, and deletes it. */
    public async take(kind: unknown, id: unknown): Promise<Uint8Array | null> {
        const files = kind === "thumb" ? this.thumbs : kind === "file" ? this.files : null;
        if (!files || typeof id !== "string") return null;
        const file = files.get(id);
        if (!file) return null;
        files.delete(id);
        try {
            return new Uint8Array(await fs.readFile(file));
        } catch {
            return null;
        } finally {
            await fs.rm(file, { force: true });
        }
    }

    /**
     * Logs out and deletes the downloads. When the app quits there is no waiting: the helper logs out on its own once
     * its input closes, and the folder goes at once.
     */
    public async end({ quitting = false } = {}): Promise<void> {
        if (this.ended) return;
        this.ended = true;
        this.write({ cmd: "logout" });
        this.child.stdin.end();
        if (quitting) {
            rmSync(this.dir, { recursive: true, force: true });
            return;
        }
        const timer = setTimeout(() => this.child.kill(), END_TIMEOUT_MS);
        await this.exited;
        clearTimeout(timer);
        await fs.rm(this.dir, { recursive: true, force: true });
    }

    private write(command: Record<string, unknown>): boolean {
        if (!this.child.stdin.writable) return false;
        this.child.stdin.write(JSON.stringify(command) + "\n");
        return true;
    }

    private inDir(file: unknown): file is string {
        return typeof file === "string" && path.resolve(file).startsWith(this.dir + path.sep);
    }

    private onLine(line: string): void {
        let event: TelegramEvent;
        try {
            event = JSON.parse(line);
        } catch {
            return;
        }
        if (!event || typeof event.event !== "string") return;
        if ((event.event === "file" || event.event === "thumb") && typeof event.id === "string") {
            const { path: file, ...rest } = event;
            if (!this.inDir(file)) return;
            (event.event === "file" ? this.files : this.thumbs).set(event.id, file);
            this.emit(rest);
            return;
        }
        this.emit(event);
    }
}

/** The one session the app runs at a time, for the main window. */
export class TelegramBridge {
    private session: TelegramSession | null = null;

    public constructor(
        private readonly getHelper: () => string | null,
        private readonly getCredentials: () => TelegramCredentials | null,
    ) {}

    public availability(): TelegramAvailability {
        if (!this.getHelper()) return "noHelper";
        return this.getCredentials() ? "available" : "notConfigured";
    }

    /** Starts a session, ending one that runs, and returns how the build stands. */
    public async start(
        appVersion: string,
        langCode: string,
        emit: (event: TelegramEvent) => void,
    ): Promise<TelegramAvailability> {
        const helper = this.getHelper();
        const credentials = this.getCredentials();
        if (!helper) return "noHelper";
        if (!credentials) return "notConfigured";
        await this.end();
        this.session = await TelegramSession.start(helper, credentials, appVersion, langCode, emit);
        return "available";
    }

    public send(value: unknown): boolean {
        const command = toCommand(value);
        return !!command && !!this.session?.send(command);
    }

    public take(kind: unknown, id: unknown): Promise<Uint8Array | null> {
        return this.session?.take(kind, id) ?? Promise.resolve(null);
    }

    public async end(options?: { quitting?: boolean }): Promise<void> {
        const session = this.session;
        this.session = null;
        await session?.end(options);
    }
}
