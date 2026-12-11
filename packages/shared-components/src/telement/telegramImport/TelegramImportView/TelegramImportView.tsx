/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type FormEvent, type JSX, useId, useState } from "react";
import classNames from "classnames";
import { CheckboxInput, InlineSpinner, PasswordInput, TextInput } from "@vector-im/compound-web";

import { type ViewModel, useViewModel } from "../../../core/viewmodel";
import { _t } from "../../../core/i18n/i18n";
import { DialogFooterButton, DialogFooterView } from "../../core/DialogFooterView";
import styles from "./TelegramImportView.module.css";

/** Why a step failed, by the code Telement Desktop's Telegram session gives (see the helper's `protocol.rs`). */
export interface TelegramImportViewError {
    code: string;
    /** For `floodWait`, how long Telegram asks to wait. */
    seconds?: number;
}

/** A line of the checklist: the saved GIFs, the favorite stickers, or one sticker set. */
export interface TelegramImportViewItem {
    id: string;
    kind: "gifs" | "favorites" | "stickers";
    /** The set's title; the view names the saved GIFs and the favorites itself. */
    title?: string;
    count: number;
    /** For a set of animated (TGS) or video (WebM) stickers. */
    animation?: "animated" | "video";
    /** The first GIF's frame, the newest favorite, or the set's cover, once its preview is downloaded. */
    thumbSrc?: string;
    /** Whether it was imported before, which leaves it unticked and marks it Imported. */
    imported: boolean;
    checked: boolean;
}

/** Signing in: a QR code to scan, the phone number, the code Telegram sent, or the account's password. */
export type TelegramImportSignIn =
    | { kind: "qr"; /** The QR code as an image; absent until Telegram gives a token. */ qrSrc?: string }
    | {
          kind: "phone";
          /** The country calling code the phone number starts with, such as "+49". */ countryCode: string;
      }
    | {
          kind: "code";
          /** How Telegram sent the code: "app", "sms", "call", "email" or another way. */
          via: string;
          length?: number;
      }
    | { kind: "password"; hint?: string };

/** What the dialog shows. */
export type TelegramImportScreen =
    | { name: "starting" }
    | { name: "signIn"; signIn: TelegramImportSignIn; pending: boolean; error?: TelegramImportViewError }
    | { name: "loading" }
    | {
          name: "choose";
          /** The account's phone number, masked, such as "+49 151 •••• 4417". */
          account?: string;
          items: TelegramImportViewItem[];
          /** Whether sets are still listing their stickers, which importing a set needs. */
          loading: boolean;
          error?: TelegramImportViewError;
      }
    | { name: "progress"; phase: "downloading" | "importing"; done: number; total: number; fraction: number }
    | {
          name: "done";
          gifsAdded: number;
          favoritesAdded: number;
          /** Favorites that didn't fit among the user's own, which hold `favoritesLimit`. */
          favoritesLeftOut: number;
          favoritesLimit: number;
          setsImported: number;
          /** GIFs, favorites and sets that couldn't be imported. */
          failed: number;
      }
    | { name: "failed"; error: TelegramImportViewError }
    | { name: "unsupported"; reason: "noHelper" | "notConfigured" };

export interface TelegramImportViewSnapshot {
    screen: TelegramImportScreen;
}

export interface TelegramImportViewActions {
    /** Switches sign-in to the QR code. */
    useQr: () => void;
    /** Switches sign-in to the phone number. */
    usePhone: () => void;
    submitPhone: (countryCode: string, number: string) => void;
    submitCode: (code: string) => void;
    submitPassword: (password: string) => void;
    toggle: (id: string) => void;
    /** Ticks every item not imported before, or unticks them all. */
    setAllChecked: (checked: boolean) => void;
    /** Imports the ticked items. */
    importChecked: () => void;
    /** Closes the dialog, which signs out of Telegram. */
    close: () => void;
}

export type TelegramImportViewModel = ViewModel<TelegramImportViewSnapshot, TelegramImportViewActions>;

interface TelegramImportViewProps {
    vm: TelegramImportViewModel;
}

/** What the user is told about an error, in one line. */
export function telegramImportErrorText({ code, seconds }: TelegramImportViewError): string {
    switch (code) {
        case "invalidPhone":
            return _t("telement|telegram_import|error_invalid_phone");
        case "phoneBanned":
            return _t("telement|telegram_import|error_phone_banned");
        case "signUpRequired":
            return _t("telement|telegram_import|error_no_account");
        case "codeInvalid":
            return _t("telement|telegram_import|error_code_invalid");
        case "codeExpired":
            return _t("telement|telegram_import|error_code_expired");
        case "passwordInvalid":
            return _t("telement|telegram_import|error_password_invalid");
        case "tooManyAttempts":
            return _t("telement|telegram_import|error_too_many_attempts");
        case "floodWait":
            return seconds && seconds >= 120
                ? _t("telement|telegram_import|error_wait_minutes", { count: Math.ceil(seconds / 60) })
                : _t("telement|telegram_import|error_wait_seconds", { count: seconds ?? 0 });
        case "network":
            return _t("telement|telegram_import|error_network");
        case "notConfigured":
            return _t("telement|telegram_import|unsupported_not_configured");
        default:
            return _t("telement|telegram_import|error_unknown");
    }
}

function Privacy(): JSX.Element {
    return <p className={styles.privacy}>{_t("telement|telegram_import|privacy")}</p>;
}

function ErrorLine({ error }: Readonly<{ error?: TelegramImportViewError }>): JSX.Element | null {
    if (!error) return null;
    return (
        <p className={styles.error} role="alert">
            {telegramImportErrorText(error)}
        </p>
    );
}

function Message({ children, spinner = false }: Readonly<{ children: string; spinner?: boolean }>): JSX.Element {
    return (
        <p className={styles.message} role="status">
            {spinner && <InlineSpinner aria-hidden />}
            {children}
        </p>
    );
}

function QrSignIn({
    vm,
    qrSrc,
    error,
}: Readonly<{ vm: TelegramImportViewModel; qrSrc?: string; error?: TelegramImportViewError }>): JSX.Element {
    return (
        <>
            <div className={styles.qr}>
                <div className={styles.qrTile}>
                    {qrSrc ? (
                        <img src={qrSrc} alt={_t("telement|telegram_import|qr_alt")} className={styles.qrImage} />
                    ) : (
                        <InlineSpinner aria-label={_t("telement|telegram_import|qr_loading")} />
                    )}
                </div>
                <ol className={styles.steps}>
                    <li>{_t("telement|telegram_import|qr_step_open")}</li>
                    <li>{_t("telement|telegram_import|qr_step_devices")}</li>
                    <li>{_t("telement|telegram_import|qr_step_point")}</li>
                </ol>
            </div>
            <ErrorLine error={error} />
            <Privacy />
            <DialogFooterView
                start={
                    <DialogFooterButton onClick={vm.usePhone}>
                        {_t("telement|telegram_import|use_phone")}
                    </DialogFooterButton>
                }
            >
                <DialogFooterButton onClick={vm.close}>{_t("action|cancel")}</DialogFooterButton>
            </DialogFooterView>
        </>
    );
}

/** A sign-in step with a form: its fields, the error, the privacy line and the buttons, Next submitting the form. */
function SignInForm({
    vm,
    lead,
    pending,
    error,
    start,
    onSubmit,
    children,
}: Readonly<{
    vm: TelegramImportViewModel;
    lead: string;
    pending: boolean;
    error?: TelegramImportViewError;
    start?: JSX.Element;
    onSubmit: () => void;
    children: React.ReactNode;
}>): JSX.Element {
    const submit = (event: FormEvent): void => {
        event.preventDefault();
        if (!pending) onSubmit();
    };
    // The whole step is the form, so that Enter in any field submits it as Next does
    return (
        <form className={styles.view} onSubmit={submit}>
            <p className={styles.lead}>{lead}</p>
            <div className={styles.fields}>{children}</div>
            <ErrorLine error={error} />
            <Privacy />
            <DialogFooterView start={start}>
                <DialogFooterButton onClick={vm.close}>{_t("action|cancel")}</DialogFooterButton>
                <DialogFooterButton type="submit" aria-disabled={pending || undefined}>
                    {pending && <InlineSpinner aria-hidden />}
                    {_t("action|next")}
                </DialogFooterButton>
            </DialogFooterView>
        </form>
    );
}

function PhoneSignIn({
    vm,
    countryCode,
    pending,
    error,
}: Readonly<{
    vm: TelegramImportViewModel;
    countryCode: string;
    pending: boolean;
    error?: TelegramImportViewError;
}>): JSX.Element {
    const [code, setCode] = useState(countryCode);
    const [number, setNumber] = useState("");
    return (
        <SignInForm
            vm={vm}
            lead={_t("telement|telegram_import|phone_lead")}
            pending={pending}
            error={error}
            start={<DialogFooterButton onClick={vm.useQr}>{_t("telement|telegram_import|use_qr")}</DialogFooterButton>}
            onSubmit={() => vm.submitPhone(code, number)}
        >
            <TextInput
                className={styles.countryCode}
                aria-label={_t("telement|telegram_import|country_code")}
                value={code}
                inputMode="tel"
                autoComplete="tel-country-code"
                onChange={(event) => setCode(event.currentTarget.value)}
            />
            <TextInput
                className={styles.phone}
                aria-label={_t("telement|telegram_import|phone_number")}
                placeholder={_t("telement|telegram_import|phone_number")}
                value={number}
                inputMode="tel"
                autoComplete="tel-national"
                autoFocus
                onChange={(event) => setNumber(event.currentTarget.value)}
            />
        </SignInForm>
    );
}

function codeLead(via: string): string {
    switch (via) {
        case "app":
            return _t("telement|telegram_import|code_lead_app");
        case "sms":
            return _t("telement|telegram_import|code_lead_sms");
        case "call":
        case "flashCall":
        case "missedCall":
            return _t("telement|telegram_import|code_lead_call");
        case "email":
            return _t("telement|telegram_import|code_lead_email");
        default:
            return _t("telement|telegram_import|code_lead_other");
    }
}

function CodeSignIn({
    vm,
    via,
    length,
    pending,
    error,
}: Readonly<{
    vm: TelegramImportViewModel;
    via: string;
    length?: number;
    pending: boolean;
    error?: TelegramImportViewError;
}>): JSX.Element {
    const [code, setCode] = useState("");
    return (
        <SignInForm
            vm={vm}
            lead={codeLead(via)}
            pending={pending}
            error={error}
            start={
                <DialogFooterButton onClick={vm.usePhone}>
                    {_t("telement|telegram_import|change_phone")}
                </DialogFooterButton>
            }
            onSubmit={() => vm.submitCode(code)}
        >
            <TextInput
                className={styles.code}
                aria-label={_t("telement|telegram_import|code")}
                placeholder={_t("telement|telegram_import|code")}
                value={code}
                maxLength={length ?? 16}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                onChange={(event) => setCode(event.currentTarget.value)}
            />
        </SignInForm>
    );
}

function PasswordSignIn({
    vm,
    hint,
    pending,
    error,
}: Readonly<{
    vm: TelegramImportViewModel;
    hint?: string;
    pending: boolean;
    error?: TelegramImportViewError;
}>): JSX.Element {
    const [password, setPassword] = useState("");
    return (
        <SignInForm
            vm={vm}
            lead={_t("telement|telegram_import|password_lead")}
            pending={pending}
            error={error}
            onSubmit={() => vm.submitPassword(password)}
        >
            <PasswordInput
                className={styles.password}
                aria-label={_t("telement|telegram_import|password")}
                placeholder={
                    hint
                        ? _t("telement|telegram_import|password_hint", { hint })
                        : _t("telement|telegram_import|password")
                }
                value={password}
                autoComplete="current-password"
                autoFocus
                onChange={(event) => setPassword(event.currentTarget.value)}
            />
        </SignInForm>
    );
}

function itemTitle(item: TelegramImportViewItem): string {
    if (item.kind === "gifs") return _t("telement|telegram_import|saved_gifs");
    if (item.kind === "favorites") return _t("telement|telegram_import|favorite_stickers");
    return item.title ?? "";
}

function itemSubtitle(item: TelegramImportViewItem): string {
    if (item.kind === "gifs") return _t("telement|telegram_import|gifs_count", { count: item.count });
    const stickers = _t("telement|telegram_import|stickers_count", { count: item.count });
    if (item.animation === "animated") return `${stickers} · ${_t("telement|telegram_import|animated")}`;
    if (item.animation === "video") return `${stickers} · ${_t("telement|telegram_import|video")}`;
    return stickers;
}

function ChooseItem({
    vm,
    item,
}: Readonly<{ vm: TelegramImportViewModel; item: TelegramImportViewItem }>): JSX.Element {
    const titleId = useId();
    return (
        <li className={styles.item}>
            <label className={styles.itemLabel}>
                <span className={styles.check}>
                    {!item.imported && (
                        <CheckboxInput
                            checked={item.checked}
                            aria-labelledby={titleId}
                            onChange={() => vm.toggle(item.id)}
                        />
                    )}
                </span>
                <span className={styles.thumb}>
                    {item.thumbSrc && (
                        <img
                            src={item.thumbSrc}
                            alt=""
                            className={classNames({ [styles.gifThumb]: item.kind === "gifs" })}
                        />
                    )}
                    {item.kind === "gifs" && (
                        <span className={styles.gifBadge}>{_t("telement|telegram_import|gif_badge")}</span>
                    )}
                </span>
                <span className={styles.itemText}>
                    <span id={titleId} className={styles.itemTitle}>
                        {itemTitle(item)}
                    </span>
                    <span className={styles.itemSubtitle}>{itemSubtitle(item)}</span>
                </span>
                {item.imported && <span className={styles.imported}>{_t("telement|telegram_import|imported")}</span>}
            </label>
        </li>
    );
}

function Choose({
    vm,
    account,
    items,
    loading,
    error,
}: Readonly<{ vm: TelegramImportViewModel } & Extract<TelegramImportScreen, { name: "choose" }>>): JSX.Element {
    const choosable = items.filter((item) => !item.imported);
    const checked = choosable.filter((item) => item.checked).length;
    const allChecked = choosable.length > 0 && checked === choosable.length;
    return (
        <>
            <div className={styles.chooseHeader}>
                <p className={styles.lead}>
                    {account
                        ? _t("telement|telegram_import|choose_lead_account", { account })
                        : _t("telement|telegram_import|choose_lead")}
                </p>
                {choosable.length > 1 && (
                    <DialogFooterButton className={styles.selectAll} onClick={() => vm.setAllChecked(!allChecked)}>
                        {allChecked
                            ? _t("telement|telegram_import|deselect_all")
                            : _t("telement|telegram_import|select_all")}
                    </DialogFooterButton>
                )}
            </div>
            {items.length > 0 ? (
                <ul className={styles.items} aria-label={_t("telement|telegram_import|choose_list")}>
                    {items.map((item) => (
                        <ChooseItem key={item.id} vm={vm} item={item} />
                    ))}
                </ul>
            ) : (
                <Message>{_t("telement|telegram_import|nothing_to_import")}</Message>
            )}
            <ErrorLine error={error} />
            {items.length === 0 ? (
                <DialogFooterView>
                    <DialogFooterButton onClick={vm.close}>{_t("action|close")}</DialogFooterButton>
                </DialogFooterView>
            ) : (
                <DialogFooterView>
                    <DialogFooterButton onClick={vm.close}>{_t("action|cancel")}</DialogFooterButton>
                    <DialogFooterButton onClick={vm.importChecked} disabled={checked === 0 || loading}>
                        {loading && <InlineSpinner aria-hidden />}
                        {_t("telement|telegram_import|import_count", { count: checked })}
                    </DialogFooterButton>
                </DialogFooterView>
            )}
        </>
    );
}

function Progress({
    vm,
    phase,
    done,
    total,
    fraction,
}: Readonly<{ vm: TelegramImportViewModel } & Extract<TelegramImportScreen, { name: "progress" }>>): JSX.Element {
    const label =
        phase === "downloading"
            ? _t("telement|telegram_import|downloading", { done, total })
            : _t("telement|telegram_import|importing", { done, total });
    return (
        <>
            <p className={styles.lead} role="status">
                {label}
            </p>
            <div
                className={styles.bar}
                role="progressbar"
                aria-label={label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(fraction * 100)}
            >
                <span style={{ inlineSize: `${Math.min(100, Math.max(0, fraction * 100))}%` }} />
            </div>
            <DialogFooterView>
                <DialogFooterButton onClick={vm.close}>{_t("action|cancel")}</DialogFooterButton>
            </DialogFooterView>
        </>
    );
}

function Done({
    vm,
    gifsAdded,
    favoritesAdded,
    favoritesLeftOut,
    favoritesLimit,
    setsImported,
    failed,
}: Readonly<{ vm: TelegramImportViewModel } & Extract<TelegramImportScreen, { name: "done" }>>): JSX.Element {
    const lines = [
        gifsAdded > 0 && _t("telement|telegram_import|done_gifs", { count: gifsAdded }),
        favoritesAdded > 0 && _t("telement|telegram_import|done_favorites", { count: favoritesAdded }),
        setsImported > 0 && _t("telement|telegram_import|done_sets", { count: setsImported }),
        favoritesLeftOut > 0 &&
            _t("telement|telegram_import|done_favorites_full", { count: favoritesLeftOut, max: favoritesLimit }),
        failed > 0 && _t("telement|telegram_import|done_failed", { count: failed }),
        gifsAdded + favoritesAdded + favoritesLeftOut + setsImported + failed === 0 &&
            _t("telement|telegram_import|done_nothing"),
        _t("telement|telegram_import|done_signed_out"),
    ].filter((line): line is string => typeof line === "string");
    return (
        <>
            <div className={styles.summary} role="status">
                {lines.map((line) => (
                    <p key={line}>{line}</p>
                ))}
            </div>
            <DialogFooterView>
                <DialogFooterButton onClick={vm.close}>{_t("action|done")}</DialogFooterButton>
            </DialogFooterView>
        </>
    );
}

function Closing({
    vm,
    text,
    spinner = false,
}: Readonly<{ vm: TelegramImportViewModel; text: string; spinner?: boolean }>): JSX.Element {
    return (
        <>
            <Message spinner={spinner}>{text}</Message>
            <DialogFooterView>
                <DialogFooterButton onClick={vm.close}>
                    {spinner ? _t("action|cancel") : _t("action|close")}
                </DialogFooterButton>
            </DialogFooterView>
        </>
    );
}

/**
 * The body and buttons of the Import from Telegram dialog, which signs in to the user's own Telegram account in the
 * desktop app and imports their saved GIFs, favorite stickers and sticker sets. Sign-in opens on a QR code to scan in Telegram's Link
 * Desktop Device, with the phone number, its code and the account's password as the other way; a line under it says
 * what the session reads and that it ends with the import. Then a checklist of the saved GIFs, the favorite stickers and
 * each sticker set,
 * those imported before unticked and marked Imported, imported with "Import N", with its progress and what it added.
 */
export function TelegramImportView({ vm }: Readonly<TelegramImportViewProps>): JSX.Element {
    const { screen } = useViewModel(vm);
    let body: JSX.Element;
    switch (screen.name) {
        case "starting":
            body = <Closing vm={vm} text={_t("telement|telegram_import|starting")} spinner />;
            break;
        case "loading":
            body = <Closing vm={vm} text={_t("telement|telegram_import|loading")} spinner />;
            break;
        case "signIn":
            switch (screen.signIn.kind) {
                case "qr":
                    body = <QrSignIn vm={vm} qrSrc={screen.signIn.qrSrc} error={screen.error} />;
                    break;
                case "phone":
                    body = (
                        <PhoneSignIn
                            vm={vm}
                            countryCode={screen.signIn.countryCode}
                            pending={screen.pending}
                            error={screen.error}
                        />
                    );
                    break;
                case "code":
                    body = (
                        <CodeSignIn
                            vm={vm}
                            via={screen.signIn.via}
                            length={screen.signIn.length}
                            pending={screen.pending}
                            error={screen.error}
                        />
                    );
                    break;
                case "password":
                    body = (
                        <PasswordSignIn
                            vm={vm}
                            hint={screen.signIn.hint}
                            pending={screen.pending}
                            error={screen.error}
                        />
                    );
                    break;
            }
            break;
        case "choose":
            body = <Choose vm={vm} {...screen} />;
            break;
        case "progress":
            body = <Progress vm={vm} {...screen} />;
            break;
        case "done":
            body = <Done vm={vm} {...screen} />;
            break;
        case "failed":
            body = <Closing vm={vm} text={telegramImportErrorText(screen.error)} />;
            break;
        case "unsupported":
            body = (
                <Closing
                    vm={vm}
                    text={
                        screen.reason === "notConfigured"
                            ? _t("telement|telegram_import|unsupported_not_configured")
                            : _t("telement|telegram_import|unsupported_no_helper")
                    }
                />
            );
            break;
    }
    return <div className={styles.view}>{body}</div>;
}
