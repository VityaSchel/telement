/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { TelegramBridge, TelegramSession, toCommand, type TelegramEvent } from "./telegramSession.js";

const describeOnPosix = process.platform === "win32" ? describe.skip : describe;
const HASH = "0123456789abcdef0123456789abcdef";
/** Starting Node for the fake helper can take a few seconds on a busy machine. */
const WAIT = { timeout: 10_000 };

describe("toCommand", () => {
    it("passes the commands the web app may send, with their fields only", () => {
        expect(toCommand({ cmd: "phone", phone: "+15550100", extra: 1 })).toEqual({ cmd: "phone", phone: "+15550100" });
        expect(toCommand({ cmd: "code", code: "12345" })).toEqual({ cmd: "code", code: "12345" });
        expect(toCommand({ cmd: "password", password: "secret" })).toEqual({ cmd: "password", password: "secret" });
        expect(toCommand({ cmd: "download", ids: ["1", "-2"] })).toEqual({ cmd: "download", ids: ["1", "-2"] });
        expect(toCommand({ cmd: "qr" })).toEqual({ cmd: "qr" });
        expect(toCommand({ cmd: "cancel" })).toEqual({ cmd: "cancel" });
    });

    it("refuses the bridge's own commands, unknown ones and malformed fields", () => {
        expect(toCommand({ cmd: "start", apiId: 1 })).toBeNull();
        expect(toCommand({ cmd: "logout" })).toBeNull();
        expect(toCommand({ cmd: "shell" })).toBeNull();
        expect(toCommand({ cmd: "phone", phone: "" })).toBeNull();
        expect(toCommand({ cmd: "code", code: 12345 })).toBeNull();
        expect(toCommand({ cmd: "thumbs", ids: ["1", "../x"] })).toBeNull();
        expect(toCommand({ cmd: "download", ids: "1" })).toBeNull();
        expect(toCommand(null)).toBeNull();
    });
});

/** A stand-in for the helper's `telegram` command, written in Node so that it can read JSON lines. */
const FAKE_HELPER = `
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const log = process.env.FAKE_LOG;
const say = (event) => process.stdout.write(JSON.stringify(event) + "\\n");
let dir;
readline.createInterface({ input: process.stdin }).on("line", (line) => {
    const command = JSON.parse(line);
    fs.appendFileSync(log, line + "\\n");
    if (command.cmd === "start") {
        dir = command.dir;
        say({ event: "ready" });
    } else if (command.cmd === "download") {
        const file = path.join(dir, "1.mp4");
        fs.writeFileSync(file, "gif bytes");
        say({ event: "file", id: "1", path: file, mimetype: "video/mp4", size: 9 });
        say({ event: "file", id: "2", path: "/etc/hosts", mimetype: "video/mp4", size: 9 });
        say({ event: "downloaded" });
    } else if (command.cmd === "crash") {
        process.exit(7);
    } else if (command.cmd === "logout") {
        say({ event: "loggedOut" });
        process.exit(0);
    }
});
`;

describeOnPosix("TelegramSession", () => {
    let directory: string;
    let helper: string;
    let log: string;

    beforeAll(() => {
        directory = mkdtempSync(path.join(os.tmpdir(), "telement-telegram-test-"));
        helper = path.join(directory, "telement-media");
        writeFileSync(helper, `#!${process.execPath}\n${FAKE_HELPER}`, { mode: 0o755 });
        log = path.join(directory, "commands.log");
        process.env.FAKE_LOG = log;
    });

    afterAll(() => {
        delete process.env.FAKE_LOG;
        rmSync(directory, { recursive: true, force: true });
    });

    function commands(): Record<string, unknown>[] {
        return readFileSync(log, "utf8")
            .trim()
            .split("\n")
            .map((line) => JSON.parse(line));
    }

    async function started(): Promise<{ session: TelegramSession; events: TelegramEvent[] }> {
        writeFileSync(log, "");
        const events: TelegramEvent[] = [];
        const session = await TelegramSession.start(
            helper,
            { apiId: 12345, apiHash: HASH },
            "1.12.37-1",
            "en",
            (event) => events.push(event),
        );
        await vi.waitFor(() => expect(events).toContainEqual({ event: "ready" }), WAIT);
        return { session, events };
    }

    it("starts the helper with the credentials and a folder of its own", async () => {
        const { session } = await started();
        const [start] = commands();
        expect(start).toMatchObject({
            cmd: "start",
            apiId: 12345,
            apiHash: HASH,
            appVersion: "1.12.37-1",
            langCode: "en",
        });
        expect(existsSync(start.dir as string)).toBe(true);
        await session.end();
    });

    it("hands downloaded files over once, without their paths, and drops files outside its folder", async () => {
        const { session, events } = await started();
        session.send({ cmd: "download", ids: ["1", "2"] });
        await vi.waitFor(() => expect(events).toContainEqual({ event: "downloaded" }), WAIT);
        expect(events).toContainEqual({ event: "file", id: "1", mimetype: "video/mp4", size: 9 });
        expect(events.some((event) => event.id === "2")).toBe(false);
        expect(JSON.stringify(events)).not.toContain(os.tmpdir());

        const file = await session.take("file", "1");
        expect(new TextDecoder().decode(file!)).toBe("gif bytes");
        expect(await session.take("file", "1")).toBeNull();
        expect(await session.take("thumb", "1")).toBeNull();
        expect(await session.take("file", "2")).toBeNull();
        await session.end();
    });

    it("logs out and deletes its folder when it ends, without telling the web app the helper exited", async () => {
        const { session, events } = await started();
        const dir = commands()[0].dir as string;
        await session.end();
        expect(commands().at(-1)).toEqual({ cmd: "logout" });
        expect(existsSync(dir)).toBe(false);
        expect(events.some((event) => event.event === "exited")).toBe(false);
        expect(session.send({ cmd: "qr" })).toBe(false);
    });

    it("deletes its folder at once when the app quits, and the helper still logs out", async () => {
        const { session } = await started();
        const dir = commands()[0].dir as string;
        await session.end({ quitting: true });
        expect(existsSync(dir)).toBe(false);
        await vi.waitFor(() => expect(commands().at(-1)).toEqual({ cmd: "logout" }), WAIT);
    });

    it("tells the web app when the helper stops by itself", async () => {
        const { session, events } = await started();
        session.send({ cmd: "crash" });
        await vi.waitFor(() => expect(events).toContainEqual({ event: "exited", code: 7, signal: null }), WAIT);
        await session.end();
    });

    it("tells the web app when the helper can't start, and still ends and deletes its folder", async () => {
        const folders = (): string[] =>
            readdirSync(os.tmpdir()).filter((entry) => /^telement-telegram-(?!test-)/.test(entry));
        const before = folders();
        const events: TelegramEvent[] = [];
        const session = await TelegramSession.start(
            path.join(directory, "missing"),
            { apiId: 12345, apiHash: HASH },
            "1",
            "en",
            (event) => events.push(event),
        );

        await vi.waitFor(() => expect(events).toContainEqual(expect.objectContaining({ event: "exited" })), WAIT);
        await session.end();
        expect(folders()).toEqual(before);
    });

    it("runs one session at a time through the bridge, refusing commands the web app mayn't send", async () => {
        writeFileSync(log, "");
        const events: TelegramEvent[] = [];
        const bridge = new TelegramBridge(
            () => helper,
            () => ({ apiId: 12345, apiHash: HASH }),
        );
        expect(bridge.availability()).toBe("available");
        expect(await bridge.start("1", "en", (event) => events.push(event))).toBe("available");
        await vi.waitFor(() => expect(events).toContainEqual({ event: "ready" }), WAIT);
        expect(bridge.send({ cmd: "logout" })).toBe(false);
        expect(bridge.send({ cmd: "qr" })).toBe(true);
        const firstDir = commands()[0].dir as string;

        expect(await bridge.start("1", "en", (event) => events.push(event))).toBe("available");
        expect(commands().slice(0, 3)).toEqual([
            expect.objectContaining({ cmd: "start" }),
            { cmd: "qr" },
            { cmd: "logout" },
        ]);
        expect(existsSync(firstDir)).toBe(false);
        await bridge.end();
        expect(bridge.send({ cmd: "qr" })).toBe(false);
        expect(await bridge.take("file", "1")).toBeNull();
    });

    it("says why a build can't import", async () => {
        expect(
            new TelegramBridge(
                () => null,
                () => ({ apiId: 1, apiHash: HASH }),
            ).availability(),
        ).toBe("noHelper");
        const unconfigured = new TelegramBridge(
            () => helper,
            () => null,
        );
        expect(unconfigured.availability()).toBe("notConfigured");
        expect(await unconfigured.start("1", "en", () => {})).toBe("notConfigured");
    });
});
