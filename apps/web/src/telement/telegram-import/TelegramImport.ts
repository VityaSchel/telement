/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MatrixClient } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import type BasePlatform from "../../BasePlatform";
import type { TelegramImportConnection, TelegramImportEvent } from "../../BasePlatform";
import PlatformPeg from "../../PlatformPeg";
import { filterBoolean } from "../../utils/arrays";
import { importTelegramGifs } from "../gifs/importGifs";
import { savedGifSources } from "../gifs/savedGifs";
import { saveImportedSet } from "../stickers/saveImportedSet";
import type { StickerEntry } from "../stickers/stickerCollections";
import { importTelegramFavorites, planTelegramFavorites } from "./telegramFavorites";
import { telegramStickerSet } from "./telegramStickerSet";
import { videoStill } from "./videoStill";
import {
    type TelegramFileEntry,
    type TelegramImportChoice,
    type TelegramImportError,
    type TelegramImportResult,
    type TelegramImportState,
    type TelegramLibrary,
    type TelegramSetEntry,
    telegramImportKey,
} from "./TelegramImportState";

function text(value: unknown): string | undefined {
    return typeof value === "string" ? value : undefined;
}

function count(value: unknown): number | undefined {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function list(value: unknown): unknown[] {
    return Array.isArray(value) ? value : [];
}

function record(value: unknown): Record<string, unknown> {
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function fileEntry(value: unknown): TelegramFileEntry | undefined {
    const file = record(value);
    const id = text(file.id);
    if (!id) return undefined;
    return {
        id,
        mimetype: text(file.mimetype) ?? "",
        size: count(file.size) ?? 0,
        width: count(file.width),
        height: count(file.height),
        emoji: list(file.emoji).filter((emoji): emoji is string => typeof emoji === "string"),
        hasThumb: file.hasThumb === true,
    };
}

function setEntry(value: unknown): TelegramSetEntry | undefined {
    const set = record(value);
    const id = text(set.id);
    if (!id) return undefined;
    return {
        id,
        title: text(set.title) ?? "",
        shortName: text(set.shortName) ?? "",
        count: count(set.count) ?? 0,
        kind: text(set.kind),
        cover: text(set.cover),
        stickers: Array.isArray(set.stickers) ? filterBoolean(set.stickers.map(fileEntry)) : undefined,
    };
}

function errorOf(event: TelegramImportEvent): TelegramImportError {
    return { code: text(event.code) ?? "unknown", seconds: count(event.seconds) };
}

/** A download the import waits for, which ends with the helper's `downloaded`, an error or a cancel. */
interface Download {
    resolve(): void;
    reject(error: TelegramImportError): void;
}

const CANCELLED = "cancelled";

/** The longer side of a still made from a video's first frame, the smallest preview size the helper picks. */
const STILL_SIDE = 96;

/**
 * Imports saved GIFs, favorite stickers and sticker sets from the user's own Telegram account, through the desktop
 * app's Telegram session. The dialog drives it: {@link start}, sign in with a QR code ({@link useQr}) or the phone
 * number ({@link submitPhone}, {@link submitCode}, {@link submitPassword}), then {@link importChosen} what the library
 * offers. The session is signed in in memory only and logs out when the import ends, whether it was done, closed or
 * failed.
 *
 * It outlives the dialog's view: another dialog opened over it unmounts the view, and the view made again when that one
 * closes picks the import up where it is.
 */
export class TelegramImport {
    private current: TelegramImportState = { step: "idle" };
    private readonly listeners = new Set<() => void>();
    private connection?: TelegramImportConnection;
    private library?: TelegramLibrary;
    private download?: Download;
    private readonly thumbs = new Map<string, string>();
    private readonly askedThumbs = new Set<string>();
    private account?: string;
    private ended = false;

    public constructor(
        private readonly client: MatrixClient,
        private readonly platform: BasePlatform | null = PlatformPeg.get(),
    ) {}

    public get state(): TelegramImportState {
        return this.current;
    }

    /** Calls `listener` on every change of {@link state} or of the previews. */
    public subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    /** The signed-in account's phone number as Telegram gives it, digits only, once signed in. */
    public get phone(): string | undefined {
        return this.account;
    }

    /** The object URL of a document's preview, once {@link loadThumbs} got it. */
    public thumb(id: string): string | undefined {
        return this.thumbs.get(id);
    }

    /** Starts the session, once: a view made again over a running import leaves it as it is. */
    public async start(): Promise<void> {
        if (this.current.step !== "idle" || this.ended) return;
        if (!this.platform) return this.set({ step: "unsupported", reason: "noHelper" });
        this.set({ step: "starting" });
        let started: Awaited<ReturnType<BasePlatform["startTelegramImport"]>>;
        try {
            started = await this.platform.startTelegramImport(this.onEvent);
        } catch (e) {
            logger.warn("Couldn't start the Telegram import", e);
            return this.set({ step: "error", error: { code: "unknown" } });
        }
        if (typeof started === "string") return this.set({ step: "unsupported", reason: started });
        // Closed while it started, so end() had no session to log out
        if (this.ended) return this.endSession(started);
        this.connection = started;
    }

    public submitPhone(phone: string): void {
        this.set({ step: "phone", pending: true });
        void this.send({ cmd: "phone", phone });
    }

    public useQr(): void {
        this.set({ step: "qr" });
        void this.send({ cmd: "qr" });
    }

    /** Goes back to the phone number from the QR code or the code step. */
    public usePhone(): void {
        void this.send({ cmd: "cancel" });
        this.set({ step: "phone", pending: false });
    }

    public submitCode(code: string): void {
        if (this.current.step !== "code") return;
        this.set({ ...this.current, pending: true, error: undefined });
        void this.send({ cmd: "code", code });
    }

    public submitPassword(password: string): void {
        if (this.current.step !== "password") return;
        this.set({ ...this.current, pending: true, error: undefined });
        void this.send({ cmd: "password", password });
    }

    /** Asks for the previews of documents, such as sets' covers or GIFs, which come into {@link thumb}. */
    public loadThumbs(ids: string[]): void {
        const wanted = ids.filter((id) => !this.askedThumbs.has(id));
        if (wanted.length === 0) return;
        for (const id of wanted) this.askedThumbs.add(id);
        void this.send({ cmd: "thumbs", ids: wanted });
    }

    /**
     * Downloads and imports what the user chose: saved GIFs, then each set as new packs without review, then favorite
     * stickers, which may be of those sets. Skips GIFs and favorites imported before; logs out when done. Once the
     * import ends, as when the dialog closes, it stops before the next set or the favorites.
     */
    public async importChosen(choice: TelegramImportChoice): Promise<void> {
        const library = this.library;
        if (this.current.step !== "choosing" || !library) return;
        const known = savedGifSources(this.client);
        const gifs = choice.gifs ? library.gifs.filter((gif) => !known.has(telegramImportKey(gif.id))) : [];
        const sets = library.stickerSets.filter((set) => choice.sets.includes(set.id));
        const favorites = choice.favorites ? planTelegramFavorites(this.client, library, sets) : undefined;
        const wanted = [...gifs, ...sets.flatMap((set) => set.stickers ?? []), ...(favorites?.single ?? [])];

        if (wanted.length > 0) {
            const totalBytes = wanted.reduce((sum, file) => sum + file.size, 0);
            this.set({ step: "downloading", done: 0, total: wanted.length, bytes: 0, totalBytes });
            try {
                await this.downloadAll(wanted.map((file) => file.id));
            } catch (e) {
                const error = e as TelegramImportError;
                if (error.code === "exited") this.set({ step: "error", error });
                else
                    this.set(
                        error.code === CANCELLED ? { step: "choosing", library } : { step: "choosing", library, error },
                    );
                return;
            }
        }

        const result: TelegramImportResult = {
            gifs: { added: 0, failed: 0, repeated: 0 },
            favorites: { added: 0, failed: 0, leftOut: 0 },
            sets: { imported: 0, failed: 0 },
        };
        // Counted by GIF and by sticker, as a set's stickers each take an upload
        const total = wanted.length;
        let done = 0;
        const saved = new Map<string, StickerEntry>();
        this.set({ step: "importing", done, total });
        const take = async (id: string): Promise<Blob | null> => {
            const data = await this.connection?.takeFile("file", id);
            return data ? new Blob([data]) : null;
        };
        try {
            if (gifs.length > 0) {
                result.gifs = await importTelegramGifs(this.client, gifs, take, (gifsDone) =>
                    this.set({ step: "importing", done: gifsDone, total }),
                );
                done = gifs.length;
            }
            for (const set of sets) {
                // Closing the dialog stops the import before it uploads or saves anything more
                if (this.ended) return;
                // Where the count stands once the set is done, whichever of its stickers could be read and uploaded
                const after = done + (set.stickers?.length ?? 0);
                const parsed = await telegramStickerSet(set, take);
                if (this.ended) return;
                const savedSet =
                    parsed &&
                    (await saveImportedSet(this.client, parsed, () =>
                        this.set({ step: "importing", done: Math.min(++done, after), total }),
                    ));
                if (savedSet?.saved) result.sets.imported++;
                else result.sets.failed++;
                savedSet?.stickers.forEach((sticker, id) => saved.set(id, sticker));
                done = after;
                this.set({ step: "importing", done, total });
            }
            if (this.ended) return;
            if (favorites) {
                result.favorites = await importTelegramFavorites(this.client, favorites, saved, take, () =>
                    this.set({ step: "importing", done: ++done, total }),
                );
            }
        } catch (e) {
            logger.warn("Couldn't import from Telegram", e);
            await this.end();
            this.set({ step: "error", error: { code: "unknown" } });
            return;
        }
        await this.end();
        this.set({ step: "done", result });
    }

    /** Logs out, deletes the downloads and drops the previews. Safe to call more than once. */
    public async end(): Promise<void> {
        if (this.ended) return;
        this.ended = true;
        this.download?.reject({ code: CANCELLED });
        await this.endSession(this.connection);
        for (const url of this.thumbs.values()) URL.revokeObjectURL(url);
        this.thumbs.clear();
        this.emit();
    }

    private async endSession(connection: TelegramImportConnection | undefined): Promise<void> {
        await connection?.end().catch((e) => logger.warn("Couldn't end the Telegram session", e));
    }

    private set(state: TelegramImportState): void {
        this.current = state;
        this.emit();
    }

    private emit(): void {
        for (const listener of this.listeners) listener();
    }

    private async send(command: Record<string, unknown>): Promise<void> {
        if (!this.connection || this.ended || !(await this.connection.send(command))) {
            this.fail({ code: "exited" });
        }
    }

    private downloadAll(ids: string[]): Promise<void> {
        return new Promise<void>((resolve, reject) => {
            this.download = { resolve, reject };
            void this.send({ cmd: "download", ids });
        }).finally(() => (this.download = undefined));
    }

    /** A failure: during sign-in the step shows it, later the import stops. */
    private fail(error: TelegramImportError): void {
        const state = this.current;
        switch (state.step) {
            case "phone":
            case "code":
            case "password":
                if (error.code !== "exited") return this.set({ ...state, pending: false, error });
                break;
            case "qr":
                if (error.code !== "exited") return this.set({ step: "qr", error });
                break;
            case "choosing":
                if (error.code !== "exited") return this.set({ ...state, error });
                break;
            case "downloading":
                // The import goes back to the choice, or to the error when the helper stopped
                this.download?.reject(error);
                return;
            case "done":
            case "idle":
            case "unsupported":
                return;
        }
        this.set({ step: "error", error });
    }

    private onEvent = (event: TelegramImportEvent): void => {
        if (this.ended) return;
        switch (event.event) {
            case "ready":
                return this.useQr();
            case "codeSent":
                return this.set({
                    step: "code",
                    via: text(event.via) ?? "other",
                    length: count(event.length),
                    pending: false,
                });
            case "passwordNeeded":
                return this.set({ step: "password", hint: text(event.hint), pending: false });
            case "qr":
                return this.set({ step: "qr", url: text(event.url) });
            case "signedIn":
                this.account = text(event.phone);
                this.set({ step: "loading" });
                void this.send({ cmd: "library" });
                return;
            case "library":
                this.library = {
                    gifs: filterBoolean(list(event.gifs).map(fileEntry)),
                    favorites: filterBoolean(list(event.favorites).map(fileEntry)),
                    stickerSets: filterBoolean(list(event.stickerSets).map(setEntry)),
                    emojiSets: filterBoolean(list(event.emojiSets).map(setEntry)),
                    complete: false,
                };
                return this.set({ step: "choosing", library: this.library });
            case "set":
                return this.onSet(setEntry(event.set));
            case "libraryDone":
                if (!this.library) return;
                this.library = { ...this.library, complete: true };
                if (this.current.step === "choosing") this.set({ ...this.current, library: this.library });
                return;
            case "thumb":
                void this.onThumb(text(event.id), text(event.mimetype));
                return;
            case "progress":
                if (this.current.step !== "downloading") return;
                return this.set({
                    ...this.current,
                    done: count(event.done) ?? this.current.done,
                    bytes: count(event.bytes) ?? this.current.bytes,
                });
            case "downloaded":
                this.download?.resolve();
                return;
            case "waiting":
                // Telegram asked to slow down; the helper goes on by itself, and the progress waits with it
                return;
            case "exited":
                return this.fail({ code: "exited" });
            case "error":
                if (event.code === "busy") return;
                return this.fail(errorOf(event));
        }
    };

    private onSet(set: TelegramSetEntry | undefined): void {
        if (!set || !this.library) return;
        this.library = {
            ...this.library,
            stickerSets: this.library.stickerSets.map((known) => (known.id === set.id ? set : known)),
        };
        if (this.current.step === "choosing") this.set({ ...this.current, library: this.library });
    }

    /**
     * Keeps a preview the helper downloaded. A document without a preview image comes whole when it is small, as a
     * saved GIF's MP4 can, and shows its first frame; one that is an animation (TGS) shows nothing.
     */
    private async onThumb(id: string | undefined, mimetype: string | undefined): Promise<void> {
        if (!id || this.thumbs.has(id)) return;
        const data = await this.connection?.takeFile("thumb", id);
        if (!data || this.ended) return;
        let image: Blob | null = new Blob([data], { type: mimetype });
        if (mimetype?.startsWith("video/")) image = await videoStill(image, STILL_SIDE);
        else if (!mimetype?.startsWith("image/")) image = null;
        if (!image || this.ended || this.thumbs.has(id)) return;
        this.thumbs.set(id, URL.createObjectURL(image));
        this.emit();
    }
}
