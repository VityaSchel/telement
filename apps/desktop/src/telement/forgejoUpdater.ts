/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type ChildProcess, execFile, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * Whether the app runs from where its installer put it, next to the uninstaller, rather than from the portable zip,
 * which an update by installer would turn into a second, installed copy.
 */
export function isInstalledByNsis(execPath: string, productName: string): boolean {
    return fs.existsSync(path.join(path.dirname(execPath), `Uninstall ${productName}.exe`));
}

/** A release version: Element's version and the number of the release on it, as in 1.12.37-1. */
const VERSION = /^(\d+)\.(\d+)\.(\d+)-([1-9]\d*)$/;

/** How long the helper may take to check a signature, which reads the whole file. */
const VERIFY_TIMEOUT_MS = 120_000;

/** The latest release, as the updater needs it. */
export interface LatestRelease {
    version: string;
    /** Its notes, without the checksums and their signature under them. */
    notes: string;
    date: Date;
    /** Its files' download URLs and sizes, by name. */
    assets: Map<string, { url: string; size: number }>;
}

/**
 * Compares two release versions: negative when `a` is older than `b`. A version that isn't a release one ranks below
 * every release, so it never counts as an update.
 */
export function compareVersions(a: string, b: string): number {
    const parts = (version: string): number[] => VERSION.exec(version)?.slice(1).map(Number) ?? [-1, 0, 0, 0];
    const [left, right] = [parts(a), parts(b)];
    for (let index = 0; index < 4; index++) {
        if (left[index] !== right[index]) return left[index] - right[index];
    }
    return 0;
}

/** Reads Forgejo's answer for the latest release; null for one that isn't a Telement release. */
export function parseRelease(value: unknown): LatestRelease | null {
    const release = value as {
        tag_name?: unknown;
        body?: unknown;
        published_at?: unknown;
        draft?: unknown;
        prerelease?: unknown;
        assets?: Array<{ name?: unknown; browser_download_url?: unknown; size?: unknown }>;
    } | null;
    const version = typeof release?.tag_name === "string" ? /^telement-v(.+)$/.exec(release.tag_name)?.[1] : undefined;
    if (!version || !VERSION.test(version) || release?.draft || release?.prerelease) return null;
    const assets = new Map<string, { url: string; size: number }>();
    for (const asset of release?.assets ?? []) {
        if (typeof asset.name !== "string" || typeof asset.browser_download_url !== "string") continue;
        assets.set(asset.name, {
            url: asset.browser_download_url,
            size: typeof asset.size === "number" ? asset.size : -1,
        });
    }
    const body = typeof release?.body === "string" ? release.body : "";
    return {
        version,
        notes: body.split(/\n---\n/)[0].trim(),
        date: new Date(typeof release?.published_at === "string" ? release.published_at : 0),
        assets,
    };
}

/** The release file that updates an app on this platform and architecture, or null where updates come otherwise. */
export function updateFileName(version: string, platform: string, arch: string): string | null {
    if (platform === "darwin" && arch === "arm64") return `telement-v${version}-macos-arm64.zip`;
    if (platform === "darwin" && arch === "x64") return `telement-v${version}-macos-x86_64.zip`;
    if (platform === "win32" && arch === "x64") return `telement-v${version}-windows-x86_64-setup.exe`;
    return null;
}

/** Checks a downloaded file against its signature, resolving with the signature's trusted comment or rejecting. */
export type VerifyFile = (file: string, signature: string, name: string) => Promise<string>;

/** Checks signatures with the media helper's `verify` command, against the key built into the app. */
export function helperVerifier(helper: string, publicKey: string): VerifyFile {
    return (file, signature, name) =>
        new Promise((resolve, reject) => {
            execFile(
                helper,
                ["verify", file, signature, publicKey, name],
                { timeout: VERIFY_TIMEOUT_MS, windowsHide: true },
                (error, stdout, stderr) => {
                    if (error) return reject(new Error(stderr.trim() || error.message));
                    const { trustedComment } = JSON.parse(stdout) as { trustedComment?: unknown };
                    resolve(typeof trustedComment === "string" ? trustedComment : "");
                },
            );
        });
}

export interface ForgejoUpdaterOptions {
    /** The running app's version. */
    currentVersion: string;
    platform: NodeJS.Platform;
    arch: string;
    /** Where updates are downloaded to; emptied before each download. Asked for then, as the profile can move it. */
    downloadDir: () => string;
    /** Checks a download's signature; null when the helper is missing, which turns updates off. */
    verify: () => VerifyFile | null;
    /** Squirrel.Mac, Electron's updater on macOS, which installs a verified zip that is signed like the app. */
    squirrel?: Electron.AutoUpdater;
    /** Quits the app, for the Windows installer to replace it. */
    quit: () => void;
    fetch?: typeof fetch;
    spawnInstaller?: (file: string, args: string[]) => ChildProcess;
}

/**
 * Updates the app from the latest release on Forgejo, as Electron's updater does, with the same events, for
 * `updater.ts`. Its feed URL is the Forgejo API's latest release. A newer release's file for this platform downloads
 * with its minisign signature, which the helper checks against the key built into the app, and its name in the
 * signature against the file's, before anything installs it. On macOS, Squirrel then takes the verified zip from a
 * server on 127.0.0.1 and also checks that it is signed with the app's Developer ID; on Windows the installer runs
 * silently once the app quits. Downloads go nowhere else: a file that doesn't verify is deleted and reported as an error.
 */
export class ForgejoUpdater extends EventEmitter implements Electron.AutoUpdater {
    private feedUrl = "";
    private checking = false;
    /** The version downloaded and verified, ready to install. */
    private ready?: { version: string; file: string };
    private server?: http.Server;
    private readonly fetch: typeof fetch;

    public constructor(private readonly options: ForgejoUpdaterOptions) {
        super();
        this.fetch = options.fetch ?? fetch;
    }

    public setFeedURL({ url }: Electron.FeedURLOptions): void {
        this.feedUrl = url;
    }

    public getFeedURL(): string {
        return this.feedUrl;
    }

    public checkForUpdates(): void {
        if (this.checking) return;
        this.checking = true;
        this.check()
            .catch((error: Error) => this.emit("error", error))
            .finally(() => (this.checking = false));
    }

    public quitAndInstall(): void {
        if (!this.ready) return;
        if (this.options.platform === "darwin") {
            this.options.squirrel?.quitAndInstall();
            return;
        }
        // As electron-updater did for the NSIS installer: silently, starting the app again once installed
        const installer = (this.options.spawnInstaller ?? spawnDetached)(this.ready.file, [
            "--updated",
            "/S",
            "--force-run",
        ]);
        installer.unref();
        this.emit("before-quit-for-update");
        this.options.quit();
    }

    private async check(): Promise<void> {
        const { currentVersion, platform, arch } = this.options;
        const response = await this.fetch(this.feedUrl, { headers: { accept: "application/json" } });
        if (response.status === 404) return void this.emit("update-not-available");
        if (!response.ok) throw new Error(`Forgejo answered ${response.status} for the latest release`);
        const release = parseRelease(await response.json());
        const name = release && updateFileName(release.version, platform, arch);
        const known = this.ready?.version ?? currentVersion;
        if (!release || !name || compareVersions(release.version, known) <= 0) {
            return void this.emit("update-not-available");
        }
        const file = release.assets.get(name);
        const signature = release.assets.get(`${name}.minisig`);
        if (!file || !signature) throw new Error(`The release ${release.version} has no signed ${name}`);
        const verify = this.options.verify();
        if (!verify) throw new Error("Updates can't be checked without the media helper");
        this.emit("update-available");

        const dir = this.options.downloadDir();
        await fs.promises.rm(dir, { recursive: true, force: true });
        await fs.promises.mkdir(dir, { recursive: true });
        const filePath = path.join(dir, name);
        const signaturePath = `${filePath}.minisig`;
        try {
            await this.download(signature.url, signaturePath, signature.size);
            await this.download(file.url, filePath, file.size);
            await verify(filePath, signaturePath, name);
            if (platform === "darwin") await this.handToSquirrel(release, filePath);
        } catch (error) {
            await fs.promises.rm(dir, { recursive: true, force: true });
            throw error;
        }
        this.ready = { version: release.version, file: filePath };
        this.emit("update-downloaded", {}, release.notes, release.version, release.date, file.url);
    }

    private async download(url: string, to: string, size: number): Promise<void> {
        const response = await this.fetch(url);
        if (!response.ok || !response.body) throw new Error(`Downloading ${url} failed with ${response.status}`);
        await pipeline(Readable.fromWeb(response.body as never), fs.createWriteStream(to));
        const written = (await fs.promises.stat(to)).size;
        if (size >= 0 && written !== size) throw new Error(`Downloaded ${written} bytes of ${url}, not ${size}`);
    }

    /**
     * Has Squirrel.Mac download the verified zip from a server on 127.0.0.1 that serves only that zip and a feed for
     * it, and waits until Squirrel has it ready to install, which includes its check of the app's signature.
     */
    private async handToSquirrel(release: LatestRelease, zip: string): Promise<void> {
        const squirrel = this.options.squirrel;
        if (!squirrel) throw new Error("Squirrel.Mac isn't available");
        this.server?.close();
        const server = http.createServer((request, response) => {
            const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
            if (request.url === "/feed.json") {
                // Squirrel's release list, as the feeds of releases up to 1.12.37 were
                const updateTo = {
                    version: release.version,
                    name: release.version,
                    url: `${base}/update.zip`,
                    pub_date: release.date.toISOString(),
                };
                response.writeHead(200, { "content-type": "application/json" });
                response.end(
                    JSON.stringify({
                        currentRelease: release.version,
                        releases: [{ version: release.version, updateTo }],
                    }),
                );
            } else if (request.url === "/update.zip") {
                response.writeHead(200, { "content-type": "application/zip" });
                fs.createReadStream(zip).pipe(response);
            } else {
                response.writeHead(404).end();
            }
        });
        this.server = server;
        await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
        try {
            await new Promise<void>((resolve, reject) => {
                const done = (): void => {
                    squirrel.off("error", failed);
                    resolve();
                };
                const failed = (error: Error): void => {
                    squirrel.off("update-downloaded", done);
                    reject(error);
                };
                squirrel.once("update-downloaded", done);
                squirrel.once("error", failed);
                squirrel.setFeedURL({
                    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/feed.json`,
                    serverType: "json",
                });
                squirrel.checkForUpdates();
            });
        } finally {
            server.close();
            this.server = undefined;
        }
    }
}

function spawnDetached(file: string, args: string[]): ChildProcess {
    return spawn(file, args, { detached: true, stdio: "ignore" });
}
