/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ReactNode } from "react";
import { fn } from "storybook/test";

import type { Meta, StoryObj } from "@storybook/react-vite";
import {
    TelegramImportView,
    type TelegramImportViewActions,
    type TelegramImportViewItem,
    type TelegramImportViewSnapshot,
} from "./TelegramImportView";
import { useMockedViewModel } from "../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../.storybook/withViewDocs";
import { emojiImage } from "../../stickers/stickers-mock";
import qrCode from "../../../../static/telegramLoginQr.png";
import gifFrame from "../../../../static/wideImage.png";

type TelegramImportViewProps = TelegramImportViewSnapshot & TelegramImportViewActions;

const TelegramImportViewWrapperImpl = ({
    useQr,
    usePhone,
    submitPhone,
    submitCode,
    submitPassword,
    toggle,
    setAllChecked,
    importChecked,
    close,
    ...snapshot
}: TelegramImportViewProps): ReactNode => {
    const vm = useMockedViewModel(snapshot, {
        useQr,
        usePhone,
        submitPhone,
        submitCode,
        submitPassword,
        toggle,
        setAllChecked,
        importChecked,
        close,
    });
    // As in Telement's dialog: 24px edges, Import from Telegram's 560px
    return (
        <div
            data-testid="dialog"
            style={{
                boxSizing: "border-box",
                width: 560,
                padding: 24,
                borderRadius: 30,
                background: "var(--cpd-color-bg-canvas-default)",
                boxShadow: "var(--tl-shadow-floating)",
            }}
        >
            <TelegramImportView vm={vm} />
        </div>
    );
};

const TelegramImportViewWrapper = withViewDocs(TelegramImportViewWrapperImpl, TelegramImportView);

const set = (
    id: string,
    title: string,
    emoji: string,
    count: number,
    extra: Partial<TelegramImportViewItem> = {},
): TelegramImportViewItem => ({
    id,
    kind: "stickers",
    title,
    count,
    thumbSrc: emojiImage(emoji),
    imported: false,
    checked: true,
    ...extra,
});

const ITEMS: TelegramImportViewItem[] = [
    { id: "gifs", kind: "gifs", count: 124, thumbSrc: gifFrame, imported: false, checked: true },
    { id: "favorites", kind: "favorites", count: 5, thumbSrc: emojiImage("⭐"), imported: false, checked: true },
    set("1", "Ocean friends", "🐙", 18),
    set("2", "Summer days", "🌞", 24, { animation: "animated" }),
    set("3", "Sailing club", "⛵", 12, { animation: "video" }),
    set("4", "Fruit stand", "🍉", 30),
    set("5", "Fishing trip", "🎣", 16, { imported: true, checked: false }),
];

const meta = {
    title: "Telement/Telegram Import/TelegramImportView",
    component: TelegramImportViewWrapper,
    tags: ["autodocs"],
    // The footer's buttons are accent text, whose 4.1:1 Telement accepts
    parameters: { a11y: { config: { rules: [{ id: "color-contrast", enabled: false }] } } },
    args: {
        screen: { name: "signIn", signIn: { kind: "qr", qrSrc: qrCode }, pending: false },
        useQr: fn(),
        usePhone: fn(),
        submitPhone: fn(),
        submitCode: fn(),
        submitPassword: fn(),
        toggle: fn(),
        setAllChecked: fn(),
        importChecked: fn(),
        close: fn(),
    },
} satisfies Meta<typeof TelegramImportViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The dialog opens on a QR code to scan in Telegram's Link Desktop Device, with the phone number as the other way. */
export const QrCode: Story = {};

/** Until Telegram gives a token, the tile shows a spinner. */
export const QrCodeLoading: Story = {
    args: { screen: { name: "signIn", signIn: { kind: "qr" }, pending: false } },
};

/** The phone number, after the country calling code, with a QR code as the other way. */
export const PhoneNumber: Story = {
    args: { screen: { name: "signIn", signIn: { kind: "phone", countryCode: "+49" }, pending: false } },
};

/** A phone number Telegram refused, said under the fields. */
export const PhoneNumberInvalid: Story = {
    args: {
        screen: {
            name: "signIn",
            signIn: { kind: "phone", countryCode: "+49" },
            pending: false,
            error: { code: "invalidPhone" },
        },
    },
};

/** The code Telegram sent to the Telegram app. */
export const Code: Story = {
    args: { screen: { name: "signIn", signIn: { kind: "code", via: "app", length: 5 }, pending: false } },
};

/** Telegram asks to wait after too many attempts. */
export const CodeFloodWait: Story = {
    args: {
        screen: {
            name: "signIn",
            signIn: { kind: "code", via: "sms", length: 5 },
            pending: false,
            error: { code: "floodWait", seconds: 300 },
        },
    },
};

/** The account's password, with its hint, while it is checked. */
export const Password: Story = {
    args: { screen: { name: "signIn", signIn: { kind: "password", hint: "first pet" }, pending: true } },
};

/** Reading the library after signing in. */
export const Loading: Story = {
    args: { screen: { name: "loading" } },
};

/**
 * The checklist: the saved GIFs first, with their first frame and a GIF badge, then the favorite stickers with the newest
 * one, then each sticker set with its cover, count and kind, everything new ticked, a set imported before unticked and marked Imported.
 */
export const Choose: Story = {
    args: { screen: { name: "choose", account: "+49 151 •••• 4417", items: ITEMS, loading: false } },
};

/** An account with nothing to import. */
export const ChooseNothing: Story = {
    args: { screen: { name: "choose", account: "+49 151 •••• 4417", items: [], loading: false } },
};

/** Downloading what was chosen. */
export const Downloading: Story = {
    args: { screen: { name: "progress", phase: "downloading", done: 37, total: 128, fraction: 0.31 } },
};

/** What the import added, and that the session ended. */
export const Done: Story = {
    args: {
        screen: {
            name: "done",
            gifsAdded: 120,
            favoritesAdded: 5,
            favoritesLeftOut: 0,
            favoritesLimit: 20,
            setsImported: 4,
            failed: 1,
        },
    },
};

/** The desktop app's Telegram session stopped. */
export const Failed: Story = {
    args: { screen: { name: "failed", error: { code: "exited" } } },
};

/** A browser has no desktop app to sign in to Telegram. */
export const Unsupported: Story = {
    args: { screen: { name: "unsupported", reason: "noHelper" } },
};
