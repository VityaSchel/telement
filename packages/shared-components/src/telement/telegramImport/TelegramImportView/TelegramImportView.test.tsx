/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { composeStories } from "@storybook/react-vite";
import userEvent from "@testing-library/user-event";
import { render, screen } from "@test-utils";
import { describe, expect, it, vi } from "vitest";

import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "@vector-im/compound-web/dist/style.css";
import "../../tokens.css";

import * as stories from "./TelegramImportView.stories";
import {
    TelegramImportView,
    telegramImportErrorText,
    type TelegramImportViewActions,
    type TelegramImportViewModel,
    type TelegramImportViewSnapshot,
} from "./TelegramImportView";

const { QrCode, QrCodeLoading, PhoneNumberInvalid, Choose, Done, Unsupported } = composeStories(stories);

class TestViewModel implements TelegramImportViewModel {
    public readonly useQr = vi.fn();
    public readonly usePhone = vi.fn();
    public readonly submitPhone = vi.fn<TelegramImportViewActions["submitPhone"]>();
    public readonly submitCode = vi.fn<TelegramImportViewActions["submitCode"]>();
    public readonly submitPassword = vi.fn<TelegramImportViewActions["submitPassword"]>();
    public readonly toggle = vi.fn<TelegramImportViewActions["toggle"]>();
    public readonly setAllChecked = vi.fn<TelegramImportViewActions["setAllChecked"]>();
    public readonly importChecked = vi.fn();
    public readonly close = vi.fn();
    private readonly listeners = new Set<() => void>();

    public constructor(private snapshot: TelegramImportViewSnapshot) {}

    public getSnapshot = (): TelegramImportViewSnapshot => this.snapshot;

    public subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };
}

const renderView = (screen: TelegramImportViewSnapshot["screen"]) => {
    const vm = new TestViewModel({ screen });
    return { vm, ...render(<TelegramImportView vm={vm} />) };
};

describe("TelegramImportView", () => {
    it("opens on a QR code on a white tile beside the three steps, with the phone number as a link", async () => {
        render(<QrCode />);
        const image = screen.getByRole("img", { name: "QR code to sign in to Telegram" });
        expect(getComputedStyle(image.parentElement!).backgroundColor).toBe("rgb(255, 255, 255)");
        const steps = screen.getAllByRole("listitem").map((step) => step.textContent);
        expect(steps).toEqual([
            "Open Telegram on your phone",
            "Go to Settings › Devices › Link Desktop Device",
            "Point your phone at this code",
        ]);
        expect(
            screen.getByText(
                "Telement signs in only to read your stickers and saved GIFs. The session stays in memory and ends when the import does.",
            ),
        ).toBeVisible();
        // The link at the start of the button row, Cancel at its end
        const phone = screen.getByRole("button", { name: "Sign in with phone number" });
        const cancel = screen.getByRole("button", { name: "Cancel" });
        expect(phone.getBoundingClientRect().right).toBeLessThan(cancel.getBoundingClientRect().left);
        expect(cancel.getBoundingClientRect().right).toBe(
            screen.getByTestId("dialog").getBoundingClientRect().right - 12,
        );
    });

    it("shows a spinner until Telegram gives a QR code", () => {
        render(<QrCodeLoading />);
        expect(screen.getByLabelText("Getting a QR code from Telegram")).toBeVisible();
        expect(screen.queryByRole("img", { name: "QR code to sign in to Telegram" })).toBeNull();
    });

    it("switches between the QR code and the phone number, and cancels", async () => {
        const { vm, rerender } = renderView({ name: "signIn", signIn: { kind: "qr" }, pending: false });
        await userEvent.click(screen.getByRole("button", { name: "Sign in with phone number" }));
        expect(vm.usePhone).toHaveBeenCalled();
        await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
        expect(vm.close).toHaveBeenCalled();

        const phone = new TestViewModel({
            screen: { name: "signIn", signIn: { kind: "phone", countryCode: "+49" }, pending: false },
        });
        rerender(<TelegramImportView vm={phone} />);
        await userEvent.click(screen.getByRole("button", { name: "Sign in with a QR code" }));
        expect(phone.useQr).toHaveBeenCalled();
    });

    it("sends the phone number with its country code on Next or Enter", async () => {
        const { vm } = renderView({ name: "signIn", signIn: { kind: "phone", countryCode: "+49" }, pending: false });
        expect(screen.getByRole("textbox", { name: "Country code" })).toHaveValue("+49");
        const number = screen.getByRole("textbox", { name: "Phone number" });
        expect(number).toHaveFocus();
        await userEvent.type(number, "151 2345 4417");
        await userEvent.click(screen.getByRole("button", { name: "Next" }));
        expect(vm.submitPhone).toHaveBeenCalledWith("+49", "151 2345 4417");

        await userEvent.clear(screen.getByRole("textbox", { name: "Country code" }));
        await userEvent.type(screen.getByRole("textbox", { name: "Country code" }), "+1");
        expect(screen.getByRole("textbox", { name: "Country code" })).toHaveValue("+1");
        await userEvent.type(number, "{Enter}");
        expect(vm.submitPhone).toHaveBeenCalledTimes(2);
        expect(vm.submitPhone).toHaveBeenLastCalledWith("+1", "151 2345 4417");
    });

    it("says what went wrong under the fields", () => {
        render(<PhoneNumberInvalid />);
        expect(screen.getByRole("alert")).toHaveTextContent("That phone number isn't valid.");
    });

    it("asks for the code as Telegram sent it, and doesn't send twice while it is checked", async () => {
        const { vm, rerender } = renderView({
            name: "signIn",
            signIn: { kind: "code", via: "app", length: 5 },
            pending: false,
        });
        expect(screen.getByText("Telegram sent a code to your Telegram app.")).toBeVisible();
        const code = screen.getByRole("textbox", { name: "Code" });
        expect(code).toHaveAttribute("maxLength", "5");
        await userEvent.type(code, "12345{Enter}");
        expect(vm.submitCode).toHaveBeenCalledWith("12345");

        vm.submitCode.mockClear();
        const pending = new TestViewModel({
            screen: { name: "signIn", signIn: { kind: "code", via: "sms" }, pending: true },
        });
        rerender(<TelegramImportView vm={pending} />);
        expect(screen.getByText("Telegram sent a code by SMS.")).toBeVisible();
        await userEvent.click(screen.getByRole("button", { name: "Next" }));
        expect(pending.submitCode).not.toHaveBeenCalled();
    });

    it("asks for the account's password with its hint", async () => {
        const { vm } = renderView({ name: "signIn", signIn: { kind: "password", hint: "first pet" }, pending: false });
        const password = screen.getByPlaceholderText("Password (hint: first pet)");
        await userEvent.type(password, "hunter2{Enter}");
        expect(vm.submitPassword).toHaveBeenCalledWith("hunter2");
    });

    it("lists the saved GIFs first, then the favorites and the sets, those imported before unticked and marked, and imports the ticked", async () => {
        render(<Choose />);
        expect(screen.getByText("Signed in as +49 151 •••• 4417. Choose what to import.")).toBeVisible();
        const rows = screen.getAllByRole("listitem");
        expect(rows.map((row) => row.textContent)).toEqual([
            "GIFSaved GIFs124 GIFs",
            "Favorite stickers5 stickers",
            "Ocean friends18 stickers",
            "Summer days24 stickers · Animated",
            "Sailing club12 stickers · Video",
            "Fruit stand30 stickers",
            "Fishing trip16 stickersImported",
        ]);
        expect(screen.getAllByRole("checkbox")).toHaveLength(6);
        expect(screen.getByRole("checkbox", { name: "Saved GIFs" })).toBeChecked();
        expect(screen.getByRole("button", { name: "Import 6" })).toBeEnabled();
    });

    it("ticks and unticks an item from anywhere on its row, and can't import nothing", async () => {
        const { vm } = renderView({
            name: "choose",
            items: [{ id: "gifs", kind: "gifs", count: 3, imported: false, checked: false }],
            loading: false,
        });
        expect(screen.getByText("Choose what to import.")).toBeVisible();
        await userEvent.click(screen.getByText("3 GIFs"));
        expect(vm.toggle).toHaveBeenCalledWith("gifs");
        expect(screen.getByRole("button", { name: "Import 0" })).toBeDisabled();
    });

    it("selects every item not imported before, or deselects them all once all are ticked", async () => {
        const item = (id: string, checked: boolean, imported = false) => ({
            id,
            kind: "stickers" as const,
            title: id,
            count: 1,
            imported,
            checked,
        });
        const { vm, rerender } = renderView({
            name: "choose",
            items: [item("a", true), item("b", false), item("c", false, true)],
            loading: false,
        });
        await userEvent.click(screen.getByRole("button", { name: "Select all" }));
        expect(vm.setAllChecked).toHaveBeenCalledWith(true);

        const all = new TestViewModel({
            screen: {
                name: "choose",
                items: [item("a", true), item("b", true), item("c", false, true)],
                loading: false,
            },
        });
        rerender(<TelegramImportView vm={all} />);
        await userEvent.click(screen.getByRole("button", { name: "Deselect all" }));
        expect(all.setAllChecked).toHaveBeenCalledWith(false);
    });

    it("offers no Select all for a single item", () => {
        renderView({
            name: "choose",
            items: [{ id: "gifs", kind: "gifs", count: 3, imported: false, checked: true }],
            loading: false,
        });
        expect(screen.queryByRole("button", { name: /Select all|Deselect all/ })).toBeNull();
    });

    it("shows how the import went, and that it signed out", () => {
        render(<Done />);
        expect(screen.getByRole("status")).toHaveTextContent(
            "120 GIFs added to your GIFs.5 stickers added to your favorites.4 sticker sets imported.1 item couldn't be imported.Telement signed out of Telegram.",
        );
    });

    it("says which favorites found no room, rather than that there was nothing to import", () => {
        renderView({
            name: "done",
            gifsAdded: 0,
            favoritesAdded: 0,
            favoritesLeftOut: 2,
            favoritesLimit: 20,
            setsImported: 0,
            failed: 0,
        });
        expect(screen.getByRole("status")).toHaveTextContent(
            "2 favorite stickers didn't fit: Telement keeps 20.Telement signed out of Telegram.",
        );
    });

    it("says why a browser can't import", () => {
        render(<Unsupported />);
        expect(screen.getByText("Importing from a Telegram account needs the Telement desktop app.")).toBeVisible();
        expect(screen.getByRole("button", { name: "Close" })).toBeVisible();
    });

    it("words Telegram's waits in seconds or minutes", () => {
        expect(telegramImportErrorText({ code: "floodWait", seconds: 30 })).toBe(
            "Too many attempts. Try again in 30 seconds.",
        );
        expect(telegramImportErrorText({ code: "floodWait", seconds: 300 })).toBe(
            "Too many attempts. Try again in 5 minutes.",
        );
        expect(telegramImportErrorText({ code: "exited" })).toBe("Something went wrong with Telegram. Try again.");
    });
});
