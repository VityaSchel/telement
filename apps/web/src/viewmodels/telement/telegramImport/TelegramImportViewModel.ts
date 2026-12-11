/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    BaseViewModel,
    type TelegramImportScreen,
    type TelegramImportViewItem,
    type TelegramImportViewModel as TelegramImportViewModelInterface,
    type TelegramImportViewSnapshot,
} from "@element-hq/web-shared-components";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";
import { toDataURL } from "qrcode";
import { logger } from "matrix-js-sdk/src/logger";

import { COUNTRIES } from "../../../phonenumber";
import { telegramGifSource } from "../../../telement/gifs/importGifs";
import { savedGifSources } from "../../../telement/gifs/savedGifs";
import { findImportedPacks } from "../../../telement/stickers/importStickerPack";
import { MAX_FAVORITE_STICKERS } from "../../../telement/stickers/stickerCollections";
import { newTelegramFavorites } from "../../../telement/telegramImport/telegramFavorites";
import { TelegramImport } from "../../../telement/telegramImport/TelegramImport";
import type { TelegramImportStep, TelegramLibrary } from "../../../telement/telegramImport/TelegramImportState";

/** The checklist's line of the saved GIFs. */
const GIFS_ID = "gifs";

/** The checklist's line of the favorite stickers. */
const FAVORITES_ID = "favorites";

export interface TelegramImportViewModelProps {
    client: MatrixClient;
    /**
     * The import to drive, which the dialog keeps for as long as it is open, so that it goes on while another dialog
     * over it unmounts this view model. Without one, the view model makes its own and ends it when disposed.
     */
    telegram?: TelegramImport;
    /** The user's locale, such as "de-DE", whose country the phone number's calling code starts as. */
    locale?: string;
    /** Closes the dialog. */
    onClose?: () => void;
}

/** The calling code of the locale's country, such as "+49" for "de-DE", or "+" when it has none. */
export function localeCallingCode(locale: string): string {
    const region = (() => {
        try {
            return new Intl.Locale(locale).maximize().region;
        } catch {
            return undefined;
        }
    })();
    const country = COUNTRIES.find((entry) => entry.iso2 === region);
    return country ? `+${country.prefix}` : "+";
}

/**
 * A phone number with its middle hidden, as "+49 151 •••• 4417": the calling code that starts it, the first three
 * digits after it, and the last four.
 */
export function maskPhone(phone: string): string {
    const digits = phone.replace(/\D/g, "");
    const prefix = COUNTRIES.map((country) => country.prefix)
        .filter((code) => digits.startsWith(code))
        .sort((a, b) => b.length - a.length)[0];
    const national = prefix ? digits.slice(prefix.length) : digits;
    const last = national.slice(-4);
    const first = national.length >= 8 ? `${national.slice(0, 3)} ` : "";
    return `${prefix ? `+${prefix} ` : "+"}${first}•••• ${last}`;
}

/**
 * View model of the Import from Telegram dialog. It drives a {@link TelegramImport}: sign-in opens on the QR code, with
 * the phone number, its code and the password as the other way; then the checklist of the saved GIFs, the favorite
 * stickers and each sticker set, everything new ticked and what was imported before marked; then the import. Closing the dialog ends the session,
 * which signs out of Telegram; being disposed only ends an import the view model made itself.
 */
export class TelegramImportViewModel
    extends BaseViewModel<TelegramImportViewSnapshot, TelegramImportViewModelProps>
    implements TelegramImportViewModelInterface
{
    private readonly telegram: TelegramImport;
    private readonly countryCode: string;
    private typedPhone?: string;
    private qr?: { url: string; src?: string };
    /** What the user ticked or unticked, by item. */
    private readonly checked = new Map<string, boolean>();

    public constructor(props: TelegramImportViewModelProps) {
        super(props, { screen: { name: "starting" } });
        this.telegram = props.telegram ?? new TelegramImport(props.client);
        this.countryCode = localeCallingCode(props.locale ?? navigator.language);
        this.disposables.track(this.telegram.subscribe(this.update));
        if (!props.telegram) this.disposables.track(() => void this.telegram.end());
        void this.telegram.start();
        // Made again over an import that is under way, as after another dialog over this one closed
        this.update();
    }

    private update = (): void => {
        if (this.isDisposed) return;
        const state = this.telegram.state;
        // The dialog opens on the QR code: once the session is ready, it asks for one
        if (state.step === "phone" && this.telegram.wantsQr && !state.pending && !state.error) {
            this.telegram.useQr();
            return;
        }
        if (state.step === "qr") this.makeQr(state.url);
        if (state.step === "choosing") this.telegram.loadThumbs(this.thumbIds(state.library));
        this.snapshot.merge({ screen: this.screen(state) });
    };

    private makeQr(url: string | undefined): void {
        if (!url || this.qr?.url === url) return;
        const qr: { url: string; src?: string } = { url };
        this.qr = qr;
        toDataURL(url, { errorCorrectionLevel: "M", margin: 0, width: 320 })
            .then((src) => {
                if (this.qr !== qr) return;
                qr.src = src;
                this.update();
            })
            .catch((e) => logger.warn("Couldn't draw the Telegram QR code", e));
    }

    private thumbIds(library: TelegramLibrary): string[] {
        const firsts = [library.gifs[0], library.favorites[0]].flatMap((file) => (file?.hasThumb ? [file.id] : []));
        const covers = library.stickerSets.flatMap((set) => (set.cover ? [set.cover] : []));
        return [...firsts, ...covers];
    }

    private items(library: TelegramLibrary): TelegramImportViewItem[] {
        const { client } = this.props;
        const items: TelegramImportViewItem[] = [];
        if (library.gifs.length > 0) {
            const known = savedGifSources(client);
            const imported = library.gifs.every((gif) => known.has(telegramGifSource(gif.id)));
            items.push({
                id: GIFS_ID,
                kind: "gifs",
                count: library.gifs.length,
                thumbSrc: this.telegram.thumb(library.gifs[0].id),
                imported,
                checked: !imported && (this.checked.get(GIFS_ID) ?? true),
            });
        }
        if (library.favorites.length > 0) {
            const imported = newTelegramFavorites(client, library).length === 0;
            items.push({
                id: FAVORITES_ID,
                kind: "favorites",
                count: library.favorites.length,
                thumbSrc: this.telegram.thumb(library.favorites[0].id),
                imported,
                checked: !imported && (this.checked.get(FAVORITES_ID) ?? true),
            });
        }
        for (const set of library.stickerSets) {
            const imported = set.shortName !== "" && findImportedPacks(client, set.shortName).length > 0;
            items.push({
                id: set.id,
                kind: "stickers",
                title: set.title || set.shortName,
                count: set.stickers?.length ?? set.count,
                animation: set.kind === "animated" || set.kind === "video" ? set.kind : undefined,
                thumbSrc: set.cover ? this.telegram.thumb(set.cover) : undefined,
                imported,
                checked: !imported && (this.checked.get(set.id) ?? true),
            });
        }
        return items;
    }

    private screen(state: TelegramImportStep): TelegramImportScreen {
        switch (state.step) {
            case "idle":
            case "starting":
                return { name: "starting" };
            case "unsupported":
                return { name: "unsupported", reason: state.reason };
            case "qr":
                return {
                    name: "signIn",
                    signIn: { kind: "qr", qrSrc: this.qr?.src },
                    pending: false,
                    error: state.error,
                };
            case "phone":
                return {
                    name: "signIn",
                    signIn: { kind: "phone", countryCode: this.countryCode },
                    pending: state.pending,
                    error: state.error,
                };
            case "code":
                return {
                    name: "signIn",
                    signIn: { kind: "code", via: state.via, length: state.length },
                    pending: state.pending,
                    error: state.error,
                };
            case "password":
                return {
                    name: "signIn",
                    signIn: { kind: "password", hint: state.hint },
                    pending: state.pending,
                    error: state.error,
                };
            case "loading":
                return { name: "loading" };
            case "choosing": {
                const phone = this.telegram.phone ?? this.typedPhone;
                return {
                    name: "choose",
                    account: phone ? maskPhone(phone) : undefined,
                    items: this.items(state.library),
                    loading: !state.library.complete,
                    error: state.error,
                };
            }
            case "downloading":
                return {
                    name: "progress",
                    phase: "downloading",
                    done: state.done,
                    total: state.total,
                    fraction: state.totalBytes > 0 ? state.bytes / state.totalBytes : state.done / state.total,
                };
            case "importing":
                return {
                    name: "progress",
                    phase: "importing",
                    done: state.done,
                    total: state.total,
                    fraction: state.total > 0 ? state.done / state.total : 1,
                };
            case "done":
                return {
                    name: "done",
                    gifsAdded: state.result.gifs.added,
                    favoritesAdded: state.result.favorites.added,
                    favoritesLeftOut: state.result.favorites.leftOut,
                    favoritesLimit: MAX_FAVORITE_STICKERS,
                    setsImported: state.result.sets.imported,
                    failed: state.result.gifs.failed + state.result.favorites.failed + state.result.sets.failed,
                };
            case "error":
                return { name: "failed", error: state.error };
        }
    }

    public useQr = (): void => {
        this.telegram.useQr();
    };

    public usePhone = (): void => {
        this.telegram.usePhoneInstead();
    };

    public submitPhone = (countryCode: string, number: string): void => {
        const phone = `${countryCode}${number}`.replace(/[^\d+]/g, "");
        this.typedPhone = phone;
        this.telegram.usePhone(phone);
    };

    public submitCode = (code: string): void => {
        this.telegram.useCode(code.trim());
    };

    public submitPassword = (password: string): void => {
        this.telegram.usePassword(password);
    };

    public toggle = (id: string): void => {
        const item = this.screenItems().find((candidate) => candidate.id === id);
        if (!item || item.imported) return;
        this.checked.set(id, !item.checked);
        this.update();
    };

    public setAllChecked = (checked: boolean): void => {
        for (const item of this.screenItems()) {
            if (!item.imported) this.checked.set(item.id, checked);
        }
        this.update();
    };

    public importChecked = (): void => {
        const items = this.screenItems().filter((item) => item.checked && !item.imported);
        if (items.length === 0) return;
        void this.telegram.importChosen({
            gifs: items.some((item) => item.kind === "gifs"),
            favorites: items.some((item) => item.kind === "favorites"),
            sets: items.filter((item) => item.kind === "stickers").map((item) => item.id),
        });
    };

    public close = (): void => {
        void this.telegram.end();
        this.props.onClose?.();
    };

    private screenItems(): TelegramImportViewItem[] {
        const screen = this.snapshot.current.screen;
        return screen.name === "choose" ? screen.items : [];
    }
}
