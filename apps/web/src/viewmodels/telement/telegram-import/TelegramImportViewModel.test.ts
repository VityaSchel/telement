/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";

import { findImportedPacks } from "../../../telement/stickers/importStickerPack";
import { FAVORITE_STICKERS_EVENT_TYPE } from "../../../telement/stickers/stickerCollections";
import type { TelegramImport } from "../../../telement/telegram-import/TelegramImport";
import type { TelegramImportState, TelegramLibrary } from "../../../telement/telegram-import/TelegramImportState";
import { localeCallingCode, maskPhone, TelegramImportViewModel } from "./TelegramImportViewModel";

vi.mock("qrcode", () => ({ toDataURL: vi.fn(async (url: string) => `data:image/png;qr,${url}`) }));
vi.mock("../../../telement/stickers/importStickerPack", () => ({ findImportedPacks: vi.fn(() => []) }));

const LIBRARY: TelegramLibrary = {
    gifs: [
        { id: "1", mimetype: "video/mp4", size: 10, emoji: [], hasThumb: true },
        { id: "2", mimetype: "video/mp4", size: 10, emoji: [], hasThumb: false },
    ],
    favorites: [{ id: "501", mimetype: "image/webp", size: 10, emoji: ["😺"], hasThumb: true }],
    stickerSets: [
        {
            id: "100",
            title: "Ocean friends",
            shortName: "Ocean",
            count: 18,
            kind: "static",
            cover: "101",
        },
        {
            id: "200",
            title: "Summer days",
            shortName: "Summer",
            count: 24,
            kind: "animated",
            cover: "201",
        },
        { id: "300", title: "Fishing trip", shortName: "Fishing", count: 16, kind: "video" },
    ],
    emojiSets: [],
    complete: true,
};

/** A stand-in for the import, whose state the test sets. */
class FakeImport {
    public state: TelegramImportState = { step: "starting" };
    public phone?: string;
    private readonly listeners = new Set<() => void>();
    public start = vi.fn(async () => {});
    public end = vi.fn(async () => {});
    public useQr = vi.fn();
    public usePhone = vi.fn();
    public submitPhone = vi.fn();
    public submitCode = vi.fn();
    public submitPassword = vi.fn();
    public loadThumbs = vi.fn();
    public importChosen = vi.fn(async () => {});
    public thumb = vi.fn((id: string) => (id === "1" || id === "101" ? `blob:${id}` : undefined));

    public subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    public set(state: TelegramImportState): void {
        this.state = state;
        for (const listener of this.listeners) listener();
    }
}

describe("TelegramImportViewModel", () => {
    let telegram: FakeImport;
    let vm: TelegramImportViewModel;
    const client = { getAccountData: () => undefined } as unknown as MatrixClient;
    const onClose = vi.fn();

    beforeEach(() => {
        vi.mocked(findImportedPacks).mockImplementation((_client, name) =>
            name === "Fishing" ? ([{}] as ReturnType<typeof findImportedPacks>) : [],
        );
        telegram = new FakeImport();
        vm = new TelegramImportViewModel({
            client,
            telegram: telegram as unknown as TelegramImport,
            locale: "de-DE",
            onClose,
        });
    });

    afterEach(() => {
        vm.dispose();
        vi.clearAllMocks();
    });

    const screen = () => vm.getSnapshot().screen;

    it("starts the session and shows the QR code once Telegram gives one", async () => {
        expect(telegram.start).toHaveBeenCalled();
        expect(screen()).toEqual({ name: "starting" });

        telegram.set({ step: "qr" });
        expect(screen()).toEqual({ name: "signIn", signIn: { kind: "qr", qrSrc: undefined }, pending: false });
        telegram.set({ step: "qr", url: "tg://login?token=AAA" });
        await vi.waitFor(() =>
            expect(screen()).toMatchObject({ signIn: { kind: "qr", qrSrc: "data:image/png;qr,tg://login?token=AAA" } }),
        );
    });

    it("shows no QR code of the cancelled sign-in on going back to the QR code", async () => {
        telegram.set({ step: "qr", url: "tg://login?token=AAA" });
        await vi.waitFor(() => expect(screen()).toMatchObject({ signIn: { kind: "qr", qrSrc: expect.any(String) } }));
        vm.usePhone();
        telegram.set({ step: "phone", pending: false });
        vm.useQr();
        expect(telegram.useQr).toHaveBeenCalled();
        telegram.set({ step: "qr" });
        expect(screen()).toMatchObject({ signIn: { kind: "qr", qrSrc: undefined } });
    });

    it("switches to the phone number, starting with the locale's calling code, and sends it whole", () => {
        telegram.set({ step: "qr" });
        vm.usePhone();
        expect(telegram.usePhone).toHaveBeenCalled();
        telegram.set({ step: "phone", pending: false });
        expect(screen()).toEqual({
            name: "signIn",
            signIn: { kind: "phone", countryCode: "+49" },
            pending: false,
            error: undefined,
        });

        vm.submitPhone("+49", " 151 2345-4417 ");
        expect(telegram.submitPhone).toHaveBeenCalledWith("+4915123454417");
        vm.submitCode(" 12345 ");
        expect(telegram.submitCode).toHaveBeenCalledWith("12345");
        vm.submitPassword(" spaces kept ");
        expect(telegram.submitPassword).toHaveBeenCalledWith(" spaces kept ");
    });

    it("passes each sign-in step and its error to the view", () => {
        telegram.set({ step: "code", via: "sms", length: 5, pending: false, error: { code: "codeInvalid" } });
        expect(screen()).toEqual({
            name: "signIn",
            signIn: { kind: "code", via: "sms", length: 5 },
            pending: false,
            error: { code: "codeInvalid" },
        });
        telegram.set({ step: "password", hint: "pet", pending: true });
        expect(screen()).toMatchObject({ signIn: { kind: "password", hint: "pet" }, pending: true });
    });

    it("lists the saved GIFs first, then the favorites and the sets, ticking what is new and marking what was imported", () => {
        telegram.phone = "491511234417";
        telegram.set({ step: "choosing", library: LIBRARY });

        expect(telegram.loadThumbs).toHaveBeenCalledWith(["1", "501", "101", "201"]);
        expect(screen()).toEqual({
            name: "choose",
            account: "+49 151 •••• 4417",
            loading: false,
            error: undefined,
            items: [
                { id: "gifs", kind: "gifs", count: 2, thumbSrc: "blob:1", imported: false, checked: true },
                {
                    id: "favorites",
                    kind: "favorites",
                    count: 1,
                    thumbSrc: undefined,
                    imported: false,
                    checked: true,
                },
                {
                    id: "100",
                    kind: "stickers",
                    title: "Ocean friends",
                    count: 18,
                    animation: undefined,
                    thumbSrc: "blob:101",
                    imported: false,
                    checked: true,
                },
                {
                    id: "200",
                    kind: "stickers",
                    title: "Summer days",
                    count: 24,
                    animation: "animated",
                    thumbSrc: undefined,
                    imported: false,
                    checked: true,
                },
                {
                    id: "300",
                    kind: "stickers",
                    title: "Fishing trip",
                    count: 16,
                    animation: "video",
                    thumbSrc: undefined,
                    imported: true,
                    checked: false,
                },
            ],
        });
    });

    it("marks the favorites imported once the user's own have them all", () => {
        const stickers = [{ url: "mxc://example.org/a", body: "😺", info: {}, origin: "telegram:501" }];
        vi.spyOn(client, "getAccountData").mockReturnValue(
            new MatrixEvent({ type: FAVORITE_STICKERS_EVENT_TYPE, content: { stickers } }) as never,
        );
        telegram.set({ step: "choosing", library: LIBRARY });

        expect(screen()).toMatchObject({
            items: expect.arrayContaining([
                expect.objectContaining({ id: "favorites", imported: true, checked: false }),
            ]),
        });
        vi.mocked(client.getAccountData).mockRestore();
    });

    it("imports what stays ticked, and nothing imported before", () => {
        telegram.set({ step: "choosing", library: LIBRARY });
        vm.toggle("100");
        vm.toggle("300");
        vm.importChecked();
        expect(telegram.importChosen).toHaveBeenCalledWith({ gifs: true, favorites: true, sets: ["200"] });

        vm.toggle("gifs");
        vm.toggle("favorites");
        vm.toggle("200");
        telegram.importChosen.mockClear();
        vm.importChecked();
        expect(telegram.importChosen).not.toHaveBeenCalled();
    });

    it("selects every set and the GIFs, or none, leaving what was imported before alone", () => {
        telegram.set({ step: "choosing", library: LIBRARY });
        const checked = (): Record<string, boolean> => {
            const current = screen();
            if (current.name !== "choose") throw new Error(current.name);
            return Object.fromEntries(current.items.map((item) => [item.id, item.checked]));
        };
        vm.setAllChecked(false);
        expect(checked()).toEqual({ gifs: false, favorites: false, 100: false, 200: false, 300: false });
        vm.toggle("200");
        vm.setAllChecked(true);
        expect(checked()).toEqual({ gifs: true, favorites: true, 100: true, 200: true, 300: false });
        vm.importChecked();
        expect(telegram.importChosen).toHaveBeenCalledWith({ gifs: true, favorites: true, sets: ["100", "200"] });
    });

    it("shows the download and import progress, the result and a failure", () => {
        telegram.set({ step: "downloading", done: 1, total: 4, bytes: 250, totalBytes: 1000 });
        expect(screen()).toEqual({ name: "progress", phase: "downloading", done: 1, total: 4, fraction: 0.25 });
        telegram.set({ step: "importing", done: 3, total: 4 });
        expect(screen()).toMatchObject({ phase: "importing", fraction: 0.75 });
        telegram.set({
            step: "done",
            result: {
                gifs: { added: 2, failed: 1, repeated: 0 },
                favorites: { added: 3, failed: 1, leftOut: 2 },
                sets: { imported: 1, failed: 0 },
            },
        });
        expect(screen()).toEqual({
            name: "done",
            gifsAdded: 2,
            favoritesAdded: 3,
            favoritesLeftOut: 2,
            favoritesLimit: 20,
            setsImported: 1,
            failed: 2,
        });
        telegram.set({ step: "error", error: { code: "exited" } });
        expect(screen()).toEqual({ name: "failed", error: { code: "exited" } });
        telegram.set({ step: "unsupported", reason: "notConfigured" });
        expect(screen()).toEqual({ name: "unsupported", reason: "notConfigured" });
    });

    it("ends the session when it closes, but not when another dialog over it unmounts it", () => {
        telegram.set({ step: "importing", done: 3, total: 10 });
        vm.dispose();
        expect(telegram.end).not.toHaveBeenCalled();

        // The view made again once that dialog closes picks the import up where it is
        vm = new TelegramImportViewModel({ client, telegram: telegram as unknown as TelegramImport, onClose });
        expect(screen()).toEqual({ name: "progress", phase: "importing", done: 3, total: 10, fraction: 0.3 });
        telegram.set({
            step: "done",
            result: {
                gifs: { added: 0, failed: 0, repeated: 0 },
                favorites: { added: 0, failed: 0, leftOut: 0 },
                sets: { imported: 2, failed: 0 },
            },
        });
        expect(screen()).toMatchObject({ name: "done", setsImported: 2 });

        vm.close();
        expect(telegram.end).toHaveBeenCalled();
        expect(onClose).toHaveBeenCalled();
    });
});

describe("maskPhone", () => {
    it("keeps the calling code, three digits and the last four", () => {
        expect(maskPhone("491511234417")).toBe("+49 151 •••• 4417");
        expect(maskPhone("+44 7700 900123")).toBe("+44 770 •••• 0123");
        expect(maskPhone("15550100")).toBe("+1 •••• 0100");
    });
});

describe("localeCallingCode", () => {
    it("starts the phone number with the locale's country", () => {
        expect(localeCallingCode("de-DE")).toBe("+49");
        expect(localeCallingCode("en-GB")).toBe("+44");
        expect(localeCallingCode("not a locale")).toBe("+");
    });
});
