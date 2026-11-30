/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type Locator, type Page } from "@playwright/test";
import { populateLocalStorageWithCredentials, routeConfigJson } from "@element-hq/element-web-playwright-common";

import { test, expect } from "../../element-web-test";
import { getSampleFilePath } from "../../sample-files";
import { getRoomList } from "../left-panel/room-list-panel/utils";

const PACK_ROOM = "Telement stickers";

test.use({ displayName: "Alice" });

/** The stickers of the room's timeline, by their emoji. */
function timelineSticker(page: Page, emoji: string): Locator {
    return page.locator(".mx_RoomView_MessageList").getByRole("button", { name: emoji, exact: true });
}

/** Gives the sticker of a tile in the pack editor an emoji, picked by its name in the emoji picker of its popover. */
async function giveEmoji(page: Page, tile: Locator, name: string, emoji: string): Promise<void> {
    await tile.click();
    const popover = page.getByRole("dialog", { name: "The sticker's emoji" });
    await popover.getByRole("textbox", { name: "Search" }).fill(name);
    await popover.getByRole("checkbox", { name: emoji, exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(popover).not.toBeVisible();
}

test.describe("Stickers", () => {
    test(
        "creates a pack, sends from the Stickers tab, its preview and the suggestions, and deletes it",
        { tag: "@screenshot" },
        async ({ page, app, user, homeserver, browser, config }) => {
            // Two Element Web sessions and a pack's uploads: beyond the default budget
            test.setTimeout(180_000);

            const bob = await homeserver.registerUser("bob-stickers", "password", "Bob");
            const roomId = await app.client.createRoom({ name: "Sticker room", invite: [bob.userId] });
            await homeserver.csApi.request("POST", `/v3/join/${roomId}`, bob.accessToken, {});
            await app.viewRoomById(roomId);

            await app.getComposer().getByRole("button", { name: "Emoji" }).click();
            await page.getByRole("tab", { name: "Stickers" }).click();
            const tab = page.getByRole("region", { name: "Stickers" });
            await expect(tab.getByText("No sticker packs yet")).toBeVisible();
            await tab.getByRole("button", { name: "Create a pack" }).click();

            const editor = page.getByRole("dialog", { name: "Create a pack" });
            await editor.getByRole("textbox", { name: "Name" }).fill("Test moods");
            const chooser = page.waitForEvent("filechooser");
            await editor.getByRole("button", { name: "Add" }).click();
            await (await chooser).setFiles([getSampleFilePath("element.png"), getSampleFilePath("riot.png")]);
            await expect(editor.getByRole("progressbar")).toHaveCount(0, { timeout: 30_000 });
            await expect(editor.getByText("Give every sticker an emoji to save the pack.")).toBeVisible();
            await expect(editor.getByRole("button", { name: "Done" })).toBeDisabled();
            await giveEmoji(page, editor.getByRole("button", { name: "Sticker", exact: true }).first(), "smile", "😄");
            await giveEmoji(page, editor.getByRole("button", { name: "Sticker", exact: true }), "rocket", "🚀");
            await editor.getByRole("button", { name: "Done" }).click();
            await expect(editor).not.toBeVisible();
            await expect(page.getByText("Test moods has been added to your stickers.")).toBeVisible();

            // The editor closed the drawer, which reopens on the Stickers tab
            await expect(tab).not.toBeVisible();
            await app.getComposer().getByRole("button", { name: "Emoji" }).click();
            await expect(tab.getByRole("heading", { name: "Test moods" })).toBeVisible();
            await expect(tab.getByRole("button", { name: "🚀", exact: true })).toBeVisible();
            await expect(page.locator(".mx_TelementComposerDrawer")).toMatchScreenshot("drawer.png");
            await tab.getByRole("button", { name: "😄", exact: true }).click();
            await expect(tab).not.toBeVisible();
            await expect(timelineSticker(page, "😄")).toBeVisible();

            await timelineSticker(page, "😄").click();
            const sheet = page.getByRole("dialog", { name: "Test moods" });
            await expect(sheet.getByRole("button", { name: "Edit pack" })).toBeVisible();
            await expect(sheet.getByRole("button", { name: "🚀", exact: true })).toBeVisible();
            await expect(sheet).toMatchScreenshot("sheet.png");
            await sheet.getByRole("button", { name: "🚀", exact: true }).click();
            await expect(sheet).not.toBeVisible();
            await expect(timelineSticker(page, "🚀")).toHaveCount(1);

            await app.getComposerField().click();
            await page.keyboard.insertText("😄");
            const suggestions = page.getByRole("listbox", { name: "Suggested stickers" });
            await suggestions.getByRole("option", { name: "😄", exact: true }).click();
            await expect(suggestions).not.toBeVisible();
            await expect(app.getComposerField()).toHaveText("");
            await expect(timelineSticker(page, "😄")).toHaveCount(2);

            const bobContext = await browser.newContext({ baseURL: new URL(page.url()).origin });
            const bobPage = await bobContext.newPage();
            await routeConfigJson(bobContext, homeserver.baseUrl, config);
            await populateLocalStorageWithCredentials(bobPage, bob);
            await bobPage.goto(`/#/room/${roomId}`);
            // A fresh session takes a while to sync
            await expect(timelineSticker(bobPage, "😄")).toHaveCount(2, { timeout: 30_000 });
            await expect(timelineSticker(bobPage, "🚀")).toHaveCount(1);
            await expect(getRoomList(bobPage).getByText("Alice: 😄 Sticker")).toBeVisible();
            await bobContext.close();

            // The pack room exists, yet neither the chat list nor Search shows it
            await expect
                .poll(() =>
                    app.client.evaluate((client, name) => client.getRooms().some((r) => r.name === name), PACK_ROOM),
                )
                .toBe(true);
            await expect(getRoomList(page).getByText("Sticker room")).toBeVisible();
            await expect(getRoomList(page).getByText(PACK_ROOM)).toHaveCount(0);
            // Opened with its button: the shortcut differs between the test's platform and the browser's in Docker
            await page.getByRole("button", { name: /^Search \(/ }).click();
            const spotlight = page.getByRole("dialog", { name: "Search dialog" });
            const query = spotlight.getByRole("textbox", { name: "Search" });
            await query.fill(PACK_ROOM);
            await expect(spotlight.getByRole("option").filter({ hasText: PACK_ROOM })).toHaveCount(0);
            await query.fill("Sticker room");
            await expect(spotlight.getByRole("option").filter({ hasText: "Sticker room" })).not.toHaveCount(0);
            await page.keyboard.press("Escape");

            const settings = await app.settings.openUserSettings("Stickers");
            const row = settings.getByRole("listitem").filter({ hasText: "Test moods" });
            await row.getByRole("button", { name: "Delete Test moods" }).click();
            const confirmation = page
                .getByRole("dialog")
                .filter({ has: page.getByRole("heading", { name: "Delete Test moods?" }) });
            await confirmation.getByRole("button", { name: "Delete pack" }).click();
            await expect(page.getByText("Test moods is no longer in your stickers.")).toBeVisible();
            await expect(settings.getByText("Test moods")).toHaveCount(0);
        },
    );
});
