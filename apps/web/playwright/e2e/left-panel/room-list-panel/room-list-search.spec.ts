/*
 * Copyright 2025 New Vector Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import { type Page } from "@playwright/test";
import { rejectToast } from "@element-hq/element-web-playwright-common";

import { test, expect } from "../../../element-web-test";
import { createFillerRooms, getRoomList, getSearchSection, sortAlphabetically } from "./utils";

test.describe("Search section of the room list", () => {
    test.beforeEach(async ({ page, app, user }) => {
        // The toasts are displayed above the search section
        await rejectToast(page, "Verify this device");
        await rejectToast(page, "Notifications");
    });

    test("should render the search section", { tag: "@screenshot" }, async ({ page, app, user }) => {
        const searchSection = getSearchSection(page);
        // exact=false to ignore the shortcut which is related to the OS
        await expect(searchSection.getByRole("combobox", { name: "Search", exact: false })).toBeVisible();
        await expect(searchSection).toMatchScreenshot("search-section.png");
    });

    // Telement: a real field, as in Telegram, whose results take the chat list's place
    test(
        "searches chats as the user types, then people, rooms and messages, Enter opening the first",
        { tag: "@screenshot" },
        async ({ page, app, user, bot }) => {
            await app.client.createRoom({ name: "Holiday trip" });
            const design = await app.client.createRoom({ name: "Design team", invite: [bot.credentials!.userId] });
            await bot.joinRoom(design);
            await bot.sendMessage(design, "The holiday photos are up");
            await app.client.createRoom({ name: "Garden" });

            const field = getSearchSection(page).getByRole("combobox", { name: "Search", exact: false });
            await field.click();
            const results = page.getByRole("region", { name: "Search results" });
            await expect(results).toBeVisible();
            // The results cover the chat list, which keeps its place under them, out of reach
            await expect(page.locator(".mx_RoomListPanel_list")).toHaveAttribute("inert");
            await field.fill("holiday");

            const chats = results.getByRole("listbox", { name: "Chats" });
            await expect(chats.getByRole("option")).toHaveCount(1);
            await expect(chats.getByRole("option", { name: /Holiday trip/ })).toHaveAttribute("aria-selected", "true");
            const messages = results.getByRole("listbox", { name: "Messages" });
            await expect(messages.getByRole("option", { name: /The holiday photos are up/ })).toBeVisible();
            await expect(page.getByRole("navigation", { name: "Room list" })).toMatchScreenshot("search-results.png", {
                css: ".mx_RoomListPanel [class*='_date_'] { visibility: hidden; }",
            });

            await page.keyboard.press("Enter");
            await expect(page.getByRole("main").getByRole("heading", { name: "Holiday trip" })).toBeVisible();
            await expect(results).not.toBeVisible();
            await expect(field).toHaveValue("");
            await expect(page.locator(".mx_RoomListPanel_list")).not.toHaveAttribute("inert");
        },
    );

    test("opens a message at it from the search, which stays open for the next one", async ({ page, app, bot }) => {
        const design = await app.client.createRoom({ name: "Design team", invite: [bot.credentials!.userId] });
        await bot.joinRoom(design);
        await bot.sendMessage(design, "Meet after the holiday");

        const field = getSearchSection(page).getByRole("combobox", { name: "Search", exact: false });
        await field.fill("holiday");
        await page
            .getByRole("listbox", { name: "Messages" })
            .getByRole("option", { name: /Meet after the holiday/ })
            .click();

        await expect(page.getByRole("main").getByRole("heading", { name: "Design team" })).toBeVisible();
        await expect(page.locator(".mx_RoomView_MessageList").getByText("Meet after the holiday")).toBeVisible();
        await expect(page.getByRole("region", { name: "Search results" })).toBeVisible();
        await field.press("Escape");
        await expect(field).toHaveValue("");
        await field.press("Escape");
        await expect(page.getByRole("region", { name: "Search results" })).not.toBeVisible();
        await expect(field).not.toBeFocused();
    });

    test("takes the focus from ⇧⌘F, and the characters typed on the chat list", async ({ page, app, user }) => {
        await app.client.createRoom({ name: "Garden" });
        const field = getSearchSection(page).getByRole("combobox", { name: "Search", exact: false });

        await page.keyboard.press("ControlOrMeta+Shift+F");
        await expect(field).toBeFocused();
        await expect(page.getByRole("region", { name: "Search results" })).toBeVisible();
        await field.press("Escape");

        await getRoomList(page)
            .getByRole("option", { name: /Garden/ })
            .focus();
        await page.keyboard.type("gar");
        await expect(field).toBeFocused();
        await expect(field).toHaveValue("gar");
        await expect(
            page.getByRole("listbox", { name: "Chats" }).getByRole("option", { name: /Garden/ }),
        ).toBeVisible();
    });

    test("should open the room directory when the search button is clicked", async ({ page, app, user }) => {
        const searchSection = getSearchSection(page);
        await searchSection.getByRole("button", { name: "Explore rooms" }).click();
        const dialog = page.getByRole("dialog", { name: "Search dialog" });
        // The room directory should be displayed
        await expect(dialog).toBeVisible();
        // The public room filter should be displayed
        await expect(dialog.getByText("Public rooms")).toBeVisible();
    });

    /** Telement: search for `name` in the chat list's field and pick the first chat. */
    async function pickRoomFromSearch(page: Page, name: string): Promise<void> {
        await getSearchSection(page).getByRole("combobox", { name: "Search", exact: false }).fill(name);
        const results = page.getByRole("region", { name: "Search results" });
        await results.getByRole("listbox", { name: "Chats" }).getByRole("option").first().click();
        await expect(results).not.toBeVisible();
    }

    test("should scroll a room picked from the search into view", async ({ page, app, user }) => {
        // A room named so it sorts to the very bottom under A-Z, pushed below the fold by fillers.
        await app.client.createRoom({ name: "zzz search target" });
        await createFillerRooms(app, 20);
        await sortAlphabetically(page);

        const targetRow = getRoomList(page).getByRole("option", { name: "Open room zzz search target" });
        await expect(targetRow).not.toBeInViewport();

        await pickRoomFromSearch(page, "zzz search target");

        await expect(targetRow).toBeInViewport();
    });
});
