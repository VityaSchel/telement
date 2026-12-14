/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";

import type BasePlatform from "../../BasePlatform";
import type { TelegramImportConnection, TelegramImportEvent } from "../../BasePlatform";
import { accountDataClient } from "../../test/telement/accountDataClient";
import { importTelegramGifs } from "../gifs/importGifs";
import { SAVED_GIFS_EVENT_TYPE } from "../gifs/savedGifs";
import { saveImportedSet } from "../stickers/saveImportedSet";
import { importTelegramFavorites } from "./telegramFavorites";
import { TelegramImport } from "./TelegramImport";
import { telegramImportKey } from "./TelegramImportState";
import { telegramStickerSet } from "./telegramStickerSet";
import { videoStill } from "./videoStill";

vi.mock("../gifs/importGifs", async (original) => ({
    ...(await original<typeof import("../gifs/importGifs")>()),
    importTelegramGifs: vi.fn(),
}));
vi.mock("../stickers/saveImportedSet", () => ({ saveImportedSet: vi.fn() }));
vi.mock("./telegramStickerSet", () => ({ telegramStickerSet: vi.fn() }));
vi.mock("./telegramFavorites", async (original) => ({
    ...(await original<typeof import("./telegramFavorites")>()),
    importTelegramFavorites: vi.fn(),
}));
vi.mock("./videoStill", () => ({ videoStill: vi.fn() }));

const LIBRARY: TelegramImportEvent = {
    event: "library",
    gifs: [
        { id: "1", mimetype: "video/mp4", size: 1000, width: 320, height: 240, hasThumb: true },
        { id: "2", mimetype: "video/mp4", size: 2000, hasThumb: false },
    ],
    favorites: [
        { id: "102", mimetype: "image/webp", size: 60, emoji: [], hasThumb: true },
        { id: "501", mimetype: "image/webp", size: 70, emoji: ["🐱"], hasThumb: true },
    ],
    stickerSets: [
        { id: "100", title: "Cats", shortName: "Cats", count: 2 },
        { id: "200", title: "Dogs", shortName: "Dogs", count: 1 },
    ],
    emojiSets: [{ id: "300", title: "Emoji", shortName: "Emoji", count: 9 }],
};

const CATS: TelegramImportEvent = {
    event: "set",
    set: {
        id: "100",
        title: "Cats",
        shortName: "Cats",
        count: 2,
        kind: "static",
        cover: "101",
        stickers: [
            { id: "101", mimetype: "image/webp", size: 50, emoji: ["😺"], hasThumb: true },
            { id: "102", mimetype: "image/webp", size: 60, emoji: [], hasThumb: true },
        ],
    },
};

const SAVED = { url: "mxc://example.org/cat", body: "😺", info: {} };

describe("TelegramImport", () => {
    let sent: Record<string, unknown>[];
    let emit: (event: TelegramImportEvent) => void;
    let connection: { [K in keyof TelegramImportConnection]: ReturnType<typeof vi.fn> };
    let platform: BasePlatform;
    let client: MatrixClient;
    let accountData: Map<string, MatrixEvent>;
    let telegram: TelegramImport;

    beforeEach(() => {
        sent = [];
        connection = {
            send: vi.fn(async (command: Record<string, unknown>) => {
                sent.push(command);
                return true;
            }),
            takeFile: vi.fn(async (_kind: string, id: string) => new Uint8Array([Number(id) % 256])),
            end: vi.fn(async () => {}),
        };
        platform = {
            startTelegramImport: vi.fn(async (onEvent: (event: TelegramImportEvent) => void) => {
                emit = onEvent;
                return connection;
            }),
        } as unknown as BasePlatform;
        ({ client, accountData } = accountDataClient());
        telegram = new TelegramImport(client, platform);
        vi.mocked(importTelegramGifs).mockImplementation(async (_client, gifs, take, onProgress) => {
            for (const [index, gif] of gifs.entries()) {
                await take(gif.id);
                onProgress?.(index + 1, gifs.length);
            }
            return { added: gifs.length, failed: 0, repeated: 0 };
        });
        vi.mocked(telegramStickerSet).mockImplementation(async (set, take) => {
            for (const sticker of set.stickers ?? []) await take(sticker.id);
            return { title: set.title, name: set.shortName, stickers: [], skipped: 0 };
        });
        vi.mocked(saveImportedSet).mockImplementation(async (_client, parsed, onSticker) => {
            parsed.stickers.forEach(() => onSticker?.());
            return { saved: true, stickers: new Map([["102", SAVED]]) };
        });
    });

    afterEach(() => {
        vi.clearAllMocks();
        vi.restoreAllMocks();
    });

    async function signedIn(): Promise<void> {
        await telegram.start();
        emit({ event: "ready" });
        telegram.usePhone();
        telegram.submitPhone("+15550100");
        emit({ event: "codeSent", via: "app", length: 5 });
        telegram.submitCode("12345");
        emit({ event: "signedIn", phone: "491511234417" });
        emit(LIBRARY);
    }

    it("says why a platform can't import", async () => {
        vi.mocked(platform.startTelegramImport).mockResolvedValue("notConfigured");
        await telegram.start();
        expect(telegram.state).toEqual({ step: "unsupported", reason: "notConfigured" });

        const web = new TelegramImport(client, null);
        await web.start();
        expect(web.state).toEqual({ step: "unsupported", reason: "noHelper" });
    });

    it("shows an error when the session can't start", async () => {
        vi.mocked(platform.startTelegramImport).mockRejectedValue(new Error("The helper is missing"));
        await telegram.start();
        expect(telegram.state).toEqual({ step: "error", error: { code: "unknown" } });
    });

    it("signs in with the phone number, the code and the password, showing each step's errors", async () => {
        const listener = vi.fn();
        telegram.subscribe(listener);
        await telegram.start();
        expect(telegram.state).toEqual({ step: "starting" });
        emit({ event: "ready" });
        expect(telegram.state).toEqual({ step: "qr" });
        telegram.usePhone();
        expect(telegram.state).toEqual({ step: "phone", pending: false });

        telegram.submitPhone("+1 555");
        expect(telegram.state).toEqual({ step: "phone", pending: true });
        emit({ event: "error", code: "invalidPhone" });
        expect(telegram.state).toEqual({ step: "phone", pending: false, error: { code: "invalidPhone" } });

        telegram.submitPhone("+15550100");
        emit({ event: "codeSent", via: "app", length: 5, nextVia: "sms", timeout: 60 });
        expect(telegram.state).toEqual({ step: "code", via: "app", length: 5, pending: false });
        telegram.submitCode("11111");
        emit({ event: "error", code: "floodWait", seconds: 30 });
        expect(telegram.state).toMatchObject({
            step: "code",
            pending: false,
            error: { code: "floodWait", seconds: 30 },
        });

        telegram.submitCode("12345");
        emit({ event: "passwordNeeded", hint: "pet" });
        expect(telegram.state).toEqual({ step: "password", hint: "pet", pending: false });
        telegram.submitPassword("hunter2");
        expect(telegram.state).toMatchObject({ step: "password", pending: true });
        emit({ event: "signedIn" });
        expect(telegram.state).toEqual({ step: "loading" });

        expect(sent).toEqual([
            { cmd: "qr" },
            { cmd: "cancel" },
            { cmd: "phone", phone: "+1 555" },
            { cmd: "phone", phone: "+15550100" },
            { cmd: "code", code: "11111" },
            { cmd: "code", code: "12345" },
            { cmd: "password", password: "hunter2" },
            { cmd: "library" },
        ]);
        expect(listener).toHaveBeenCalled();
    });

    it("opens on a QR code that refreshes, and goes to the phone number", async () => {
        await telegram.start();
        emit({ event: "ready" });
        emit({ event: "qr", url: "tg://login?token=AAA", expires: 100 });
        expect(telegram.state).toEqual({ step: "qr", url: "tg://login?token=AAA" });
        emit({ event: "qr", url: "tg://login?token=BBB", expires: 130 });
        expect(telegram.state).toMatchObject({ url: "tg://login?token=BBB" });
        telegram.usePhone();
        expect(telegram.state).toEqual({ step: "phone", pending: false });
        expect(sent).toEqual([{ cmd: "qr" }, { cmd: "cancel" }]);
    });

    it("shows an error on the QR code and on the choice, keeping them", async () => {
        await telegram.start();
        emit({ event: "ready" });
        emit({ event: "error", code: "network" });
        expect(telegram.state).toEqual({ step: "qr", error: { code: "network" } });

        telegram.usePhone();
        telegram.submitPhone("+15550100");
        emit({ event: "codeSent", via: "app", length: 5 });
        telegram.submitCode("12345");
        emit({ event: "signedIn" });
        emit(LIBRARY);
        const choosing = telegram.state;
        if (choosing.step !== "choosing") throw new Error(choosing.step);
        emit({ event: "error", code: "network" });
        expect(telegram.state).toEqual({ step: "choosing", library: choosing.library, error: { code: "network" } });
    });

    it("lists the library, fills in each set's stickers and gets previews", async () => {
        await signedIn();
        expect(telegram.state).toMatchObject({ step: "choosing", library: { complete: false } });
        emit(CATS);
        emit({ event: "libraryDone" });
        const state = telegram.state;
        if (state.step !== "choosing") throw new Error(state.step);
        expect(state.library.complete).toBe(true);
        expect(state.library.gifs.map((gif) => gif.id)).toEqual(["1", "2"]);
        expect(state.library.stickerSets[0]).toMatchObject({ kind: "static", cover: "101" });
        expect(state.library.stickerSets[0].stickers?.[0].emoji).toEqual(["😺"]);
        expect(state.library.emojiSets[0].id).toBe("300");
        expect(telegram.phone).toBe("491511234417");

        const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:thumb");
        telegram.loadThumbs(["101"]);
        expect(sent.at(-1)).toEqual({ cmd: "thumbs", ids: ["101"] });
        emit({ event: "thumb", id: "101", mimetype: "image/webp" });
        await vi.waitFor(() => expect(telegram.thumb("101")).toBe("blob:thumb"));
        telegram.loadThumbs(["101"]);
        expect(sent.filter((command) => command.cmd === "thumbs")).toHaveLength(1);
        expect(createObjectURL).toHaveBeenCalledTimes(1);
    });

    it("shows a video's first frame for a preview that came as the file itself, and nothing for an animation", async () => {
        await signedIn();
        vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:still");
        vi.mocked(videoStill).mockResolvedValue(new Blob(["still"], { type: "image/webp" }));
        emit({ event: "thumb", id: "1", mimetype: "video/mp4" });
        await vi.waitFor(() => expect(telegram.thumb("1")).toBe("blob:still"));
        expect(videoStill).toHaveBeenCalledWith(expect.any(Blob), 96);

        emit({ event: "thumb", id: "101", mimetype: "application/x-tgsticker" });
        await vi.waitFor(() => expect(connection.takeFile).toHaveBeenCalledWith("thumb", "101"));
        expect(telegram.thumb("101")).toBeUndefined();
    });

    it("starts once, so a view made again over a running import picks it up", async () => {
        await telegram.start();
        await telegram.start();
        expect(platform.startTelegramImport).toHaveBeenCalledTimes(1);
    });

    it("downloads what was chosen, skipping GIFs imported before, imports it and logs out", async () => {
        accountData.set(
            SAVED_GIFS_EVENT_TYPE,
            new MatrixEvent({
                type: SAVED_GIFS_EVENT_TYPE,
                content: { gifs: [{ url: "mxc://a", body: "GIF", info: {}, source: telegramImportKey("2") }] },
            }),
        );
        await signedIn();
        emit(CATS);
        emit({ event: "libraryDone" });

        const imported = telegram.importChosen({ gifs: true, favorites: false, sets: ["100"] });
        expect(sent.at(-1)).toEqual({ cmd: "download", ids: ["1", "101", "102"] });
        expect(telegram.state).toEqual({ step: "downloading", done: 0, total: 3, bytes: 0, totalBytes: 1110 });
        emit({ event: "progress", done: 1, total: 3, bytes: 1000, totalBytes: 1110 });
        expect(telegram.state).toMatchObject({ done: 1, bytes: 1000 });
        emit({ event: "downloaded" });
        await imported;

        expect(vi.mocked(importTelegramGifs).mock.calls[0][1].map((gif) => gif.id)).toEqual(["1"]);
        expect(connection.takeFile.mock.calls.map(([kind, id]) => `${kind}:${id}`)).toEqual([
            "file:1",
            "file:101",
            "file:102",
        ]);
        expect(saveImportedSet).toHaveBeenCalledWith(
            client,
            expect.objectContaining({ name: "Cats" }),
            expect.any(Function),
        );
        expect(telegram.state).toEqual({
            step: "done",
            result: {
                gifs: { added: 1, failed: 0, repeated: 0 },
                favorites: { added: 0, failed: 0, leftOut: 0 },
                sets: { imported: 1, failed: 0 },
            },
        });
        expect(connection.end).toHaveBeenCalledTimes(1);
    });

    it("downloads only the favorites of no chosen set, and imports them all after the sets", async () => {
        vi.mocked(importTelegramFavorites).mockImplementation(async (_client, _plan, _saved, _take, onSingle) => {
            onSingle?.();
            return { added: 2, failed: 0, leftOut: 0 };
        });
        await signedIn();
        emit(CATS);
        emit({ event: "libraryDone" });

        const imported = telegram.importChosen({ gifs: false, favorites: true, sets: ["100"] });
        expect(sent.at(-1)).toEqual({ cmd: "download", ids: ["101", "102", "501"] });
        emit({ event: "downloaded" });
        await imported;

        const [, plan, saved] = vi.mocked(importTelegramFavorites).mock.calls[0];
        expect(plan.favorites.map(({ id }) => id)).toEqual(["102", "501"]);
        expect(plan.single.map(({ id }) => id)).toEqual(["501"]);
        expect(saved.get("102")).toBe(SAVED);
        expect(vi.mocked(importTelegramFavorites).mock.invocationCallOrder[0]).toBeGreaterThan(
            vi.mocked(saveImportedSet).mock.invocationCallOrder[0],
        );
        expect(telegram.state).toMatchObject({
            step: "done",
            result: { favorites: { added: 2, failed: 0, leftOut: 0 } },
        });
    });

    it("goes back to the choice when a download fails, and to an error when the helper stops", async () => {
        await signedIn();
        const failed = telegram.importChosen({ gifs: true, favorites: false, sets: [] });
        emit({ event: "error", code: "floodWait", seconds: 9 });
        await failed;
        expect(telegram.state).toMatchObject({ step: "choosing", error: { code: "floodWait", seconds: 9 } });

        const stopped = telegram.importChosen({ gifs: true, favorites: false, sets: [] });
        emit({ event: "exited", code: 1 });
        await stopped;
        expect(telegram.state).toEqual({ step: "error", error: { code: "exited" } });
        expect(importTelegramGifs).not.toHaveBeenCalled();
    });

    it("saves the chosen sets at once, without the pack editor, counting progress by sticker", async () => {
        await signedIn();
        emit(CATS);
        emit({ ...CATS, set: { ...(CATS.set as object), id: "200", shortName: "Dogs" } });
        emit({ event: "libraryDone" });
        vi.mocked(telegramStickerSet).mockImplementation(async (set) => ({
            title: set.title,
            name: set.shortName,
            stickers: (set.stickers ?? []).map(() => ({
                blob: new Blob(),
                emoji: [],
                kind: "still" as const,
                width: 512,
                height: 512,
            })),
            skipped: 0,
        }));
        const steps: number[] = [];
        telegram.subscribe(() => {
            const state = telegram.state;
            if (state.step === "importing") steps.push(state.done);
        });

        const imported = telegram.importChosen({ gifs: false, favorites: false, sets: ["100", "200"] });
        emit({ event: "downloaded" });
        await imported;

        expect(saveImportedSet).toHaveBeenCalledTimes(2);
        expect(steps.at(-1)).toBe(4);
        expect(Math.max(...steps)).toBe(4);
        expect(telegram.state).toMatchObject({ step: "done", result: { sets: { imported: 2, failed: 0 } } });
    });

    it("counts sets it couldn't read or save", async () => {
        await signedIn();
        emit(CATS);
        emit({ ...CATS, set: { ...(CATS.set as object), id: "200", shortName: "Dogs" } });
        vi.mocked(telegramStickerSet).mockResolvedValueOnce(null);
        vi.mocked(saveImportedSet).mockResolvedValueOnce({ saved: false, stickers: new Map() });

        const imported = telegram.importChosen({ gifs: false, favorites: false, sets: ["100", "200"] });
        emit({ event: "downloaded" });
        await imported;

        expect(telegram.state).toMatchObject({ step: "done", result: { sets: { imported: 0, failed: 2 } } });
    });

    it("logs out and shows an error when a step of the import throws", async () => {
        await signedIn();
        emit(CATS);
        vi.mocked(saveImportedSet).mockRejectedValueOnce(new Error("offline"));

        const imported = telegram.importChosen({ gifs: false, favorites: false, sets: ["100"] });
        emit({ event: "downloaded" });
        await imported;

        expect(telegram.state).toEqual({ step: "error", error: { code: "unknown" } });
        expect(connection.end).toHaveBeenCalledTimes(1);
    });

    it("logs out once when it ends, ignoring the helper after", async () => {
        await signedIn();
        await telegram.end();
        await telegram.end();
        expect(connection.end).toHaveBeenCalledTimes(1);
        emit({ event: "signedIn" });
        expect(telegram.state).toMatchObject({ step: "choosing" });
    });

    it("logs out of a session that started after the import ended", async () => {
        let resolveStart!: (started: TelegramImportConnection) => void;
        vi.mocked(platform.startTelegramImport).mockImplementationOnce(
            (onEvent) =>
                new Promise((resolve) => {
                    emit = onEvent;
                    resolveStart = resolve;
                }),
        );
        const started = telegram.start();
        await telegram.end();
        expect(connection.end).not.toHaveBeenCalled();
        resolveStart(connection as unknown as TelegramImportConnection);
        await started;
        expect(connection.end).toHaveBeenCalledTimes(1);
    });

    it("stops before the next set and the favorites once it ends while saving a set", async () => {
        await signedIn();
        emit(CATS);
        emit({ ...CATS, set: { ...(CATS.set as object), id: "200", shortName: "Dogs" } });
        vi.mocked(saveImportedSet).mockImplementationOnce(async () => {
            void telegram.end();
            return { saved: true, stickers: new Map() };
        });

        const imported = telegram.importChosen({ gifs: false, favorites: true, sets: ["100", "200"] });
        emit({ event: "downloaded" });
        await imported;

        expect(telegramStickerSet).toHaveBeenCalledTimes(1);
        expect(saveImportedSet).toHaveBeenCalledTimes(1);
        expect(importTelegramFavorites).not.toHaveBeenCalled();
        expect(telegram.state).toMatchObject({ step: "importing" });
        expect(connection.end).toHaveBeenCalledTimes(1);
    });

    it("saves no set that it was reading when it ended", async () => {
        await signedIn();
        emit(CATS);
        vi.mocked(telegramStickerSet).mockImplementationOnce(async (set) => {
            void telegram.end();
            return { title: set.title, name: set.shortName, stickers: [], skipped: 0 };
        });

        const imported = telegram.importChosen({ gifs: false, favorites: true, sets: ["100"] });
        emit({ event: "downloaded" });
        await imported;

        expect(saveImportedSet).not.toHaveBeenCalled();
        expect(importTelegramFavorites).not.toHaveBeenCalled();
    });

    it("tells a session that stopped by itself", async () => {
        await telegram.start();
        emit({ event: "ready" });
        emit({ event: "exited", code: 101, signal: null });
        expect(telegram.state).toEqual({ step: "error", error: { code: "exited" } });

        connection.send.mockResolvedValue(false);
        const again = new TelegramImport(client, platform);
        await again.start();
        emit({ event: "ready" });
        again.submitPhone("+15550100");
        await vi.waitFor(() => expect(again.state).toEqual({ step: "error", error: { code: "exited" } }));
    });
});
