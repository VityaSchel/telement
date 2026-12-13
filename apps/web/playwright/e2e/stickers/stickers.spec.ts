/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { fileURLToPath } from "node:url";
import { type Locator, type Page } from "@playwright/test";
import { populateLocalStorageWithCredentials, routeConfigJson } from "@element-hq/element-web-playwright-common";

import { test, expect } from "../../element-web-test";
import { type ElementAppPage } from "../../pages/ElementAppPage";
import { getSampleFilePath } from "../../sample-files";
import { getRoomList } from "../left-panel/room-list-panel/utils";

const PACK_ROOM = "Telement stickers";

/**
 * A zip the telegram-stickers-zip bot's own code made: still 😀 and 👍 stickers, an animated one (🐱, Telement's
 * hand-made test animation, as TGS) and a video one without emoji (that animation as WebM), and a still icon.
 */
const BOT_ZIP = fileURLToPath(new URL("../../../test/unit-tests/stickers/Telement_fixture.zip", import.meta.url));
const BOT_SET = 'Telement <fixture> & "friends"';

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

/** Creates the pack "Test moods" of one 😄 sticker from the drawer, which closes once it is saved. */
async function createOneStickerPack(page: Page, app: ElementAppPage): Promise<void> {
    await app.getComposer().getByRole("button", { name: "Emoji" }).click();
    await page.getByRole("tab", { name: "Stickers" }).click();
    await page.getByRole("region", { name: "Stickers" }).getByRole("button", { name: "Create a pack" }).click();
    const editor = page.getByRole("dialog", { name: "Create a pack" });
    await editor.getByRole("textbox", { name: "Name" }).fill("Test moods");
    const chooser = page.waitForEvent("filechooser");
    await editor.getByRole("button", { name: "Add" }).click();
    await (await chooser).setFiles([getSampleFilePath("element.png")]);
    await expect(editor.getByRole("progressbar")).toHaveCount(0, { timeout: 30_000 });
    await giveEmoji(page, editor.getByRole("button", { name: "Sticker", exact: true }), "smile", "😄");
    await editor.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText("Test moods has been added to your stickers.")).toBeVisible();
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

            // The pack room exists, yet neither the chat list nor its search shows it
            await expect
                .poll(() =>
                    app.client.evaluate((client, name) => client.getRooms().some((r) => r.name === name), PACK_ROOM),
                )
                .toBe(true);
            await expect(getRoomList(page).getByText("Sticker room")).toBeVisible();
            await expect(getRoomList(page).getByText(PACK_ROOM)).toHaveCount(0);
            const search = page.getByRole("search").getByRole("combobox", { name: "Search", exact: false });
            const chats = page.getByRole("region", { name: "Search results" }).getByRole("listbox", { name: "Chats" });
            await search.fill(PACK_ROOM);
            await expect(chats.getByRole("option").filter({ hasText: PACK_ROOM })).toHaveCount(0);
            await search.fill("Sticker room");
            await expect(chats.getByRole("option").filter({ hasText: "Sticker room" })).not.toHaveCount(0);
            // The first Escape clears the field, the second closes the results
            await search.press("Escape");
            await search.press("Escape");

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

    test("imports the Telegram bot's zip from Settings, reviews it in the editor, and sends its video sticker", async ({
        page,
        app,
        user,
    }) => {
        // The set's conversion and uploads, on top of the default budget
        test.setTimeout(150_000);
        const roomId = await app.client.createRoom({ name: "Video sticker room" });
        await app.viewRoomById(roomId);
        const settings = await app.settings.openUserSettings("Stickers");
        await expect(settings.getByRole("link", { name: "@stickerszipbot" })).toHaveAttribute(
            "href",
            "https://t.me/stickerszipbot",
        );

        const chooser = page.waitForEvent("filechooser");
        await settings.getByRole("button", { name: "Import a zip from @stickerszipbot" }).click();
        await (await chooser).setFiles(BOT_ZIP);

        // The editor opens at once on the set, its stickers with their emoji uploading in their tiles, the animated
        // one once converted to video; nothing was left out
        const editor = page.getByRole("dialog", { name: "Import a pack" });
        await expect(editor.getByRole("textbox", { name: "Name" })).toHaveValue(BOT_SET);
        await expect(editor.getByRole("note")).toHaveCount(0);
        await expect(editor.getByRole("button", { name: "Delete pack" })).toHaveCount(0);
        await expect(editor.getByRole("progressbar")).toHaveCount(0, { timeout: 60_000 });
        for (const emoji of ["😀", "🐱", "👍"]) {
            await expect(editor.getByRole("button", { name: emoji, exact: true })).toBeVisible();
        }
        await expect(editor.getByRole("button", { name: "🐱", exact: true }).locator("video")).toHaveCount(1);
        // The video sticker came without emoji, which it needs before the pack can be saved
        await expect(editor.getByRole("button", { name: "Done" })).toBeDisabled();
        await giveEmoji(page, editor.getByRole("button", { name: "Sticker", exact: true }), "rocket", "🚀");
        await editor.getByRole("button", { name: "Done" }).click();

        await expect(editor).not.toBeVisible();
        await expect(page.getByText(`${BOT_SET} has been added to your stickers.`)).toBeVisible();
        await expect(settings.getByRole("listitem").filter({ hasText: BOT_SET })).toContainText("4 stickers");
        await page.keyboard.press("Escape");

        // The video sticker goes as an m.sticker of its WebM, with its still, and loops in the chat
        await app.getComposer().getByRole("button", { name: "Emoji" }).click();
        await page.getByRole("tab", { name: "Stickers" }).click();
        await page.getByRole("region", { name: "Stickers" }).getByRole("button", { name: "🚀", exact: true }).click();
        const sticker = timelineSticker(page, "🚀");
        await expect(sticker.locator("video")).toHaveCount(1);
        await expect
            .poll(() => sticker.locator("video").evaluate((video: HTMLVideoElement) => !video.paused))
            .toBe(true);
        // Once the server has it, as the timeline shows the sticker while it is being sent
        const sentContent = () =>
            app.client.evaluate((client, roomId) => {
                const events = client.getRoom(roomId)!.getLiveTimeline().getEvents();
                return events.findLast((event) => event.getType() === "m.sticker")?.getContent() ?? null;
            }, roomId);
        await expect.poll(sentContent).not.toBeNull();
        const content = (await sentContent())!;
        expect(content).toMatchObject({
            body: "🚀",
            info: {
                "w": 256,
                "h": 150,
                "mimetype": "video/webm",
                "is_animated": true,
                "org.matrix.msc4230.is_animated": true,
                "thumbnail_info": { w: 256, h: 150, mimetype: "image/webp" },
            },
        });
        expect(content.info.thumbnail_url).not.toBe(content.url);
    });
});

test.describe("Shared sticker packs", () => {
    test.use({ permissions: ["clipboard-write", "clipboard-read"] });

    test("shares a pack, which Bob adds from a sticker and opens from its link without joining its room", async ({
        page,
        app,
        user,
        homeserver,
        browser,
        config,
    }) => {
        // Two Element Web sessions and a pack's upload: beyond the default budget
        test.setTimeout(180_000);

        const bob = await homeserver.registerUser("bob-sharing", "password", "Bob");
        const roomId = await app.client.createRoom({ name: "Sticker room", invite: [bob.userId] });
        await homeserver.csApi.request("POST", `/v3/join/${roomId}`, bob.accessToken, {});
        await app.viewRoomById(roomId);

        await createOneStickerPack(page, app);
        const tab = page.getByRole("region", { name: "Stickers" });

        // Sent before the pack is shared, so it names no pack
        await app.getComposer().getByRole("button", { name: "Emoji" }).click();
        await tab.getByRole("button", { name: "😄", exact: true }).click();
        await expect(timelineSticker(page, "😄")).toHaveCount(1);

        await timelineSticker(page, "😄").click();
        const sheet = page.getByRole("dialog", { name: "Test moods" });
        await sheet.getByRole("button", { name: "Pack options" }).click();
        await page.getByRole("menuitem", { name: "Share pack" }).click();
        const confirmation = page
            .getByRole("dialog")
            .filter({ has: page.getByRole("heading", { name: "Share Test moods?" }) });
        await expect(confirmation.getByText("become public", { exact: false })).toBeVisible();
        await confirmation.getByRole("button", { name: "Share" }).click();
        await expect(page.getByText("Test moods is shared. Copy its link from the … menu.")).toBeVisible();

        await sheet.getByRole("button", { name: "Pack options" }).click();
        await expect(page.getByRole("menuitem", { name: "Stop sharing" })).toBeVisible();
        await page.getByRole("menuitem", { name: "Copy link" }).click();
        await expect(page.getByText("Link copied")).toBeVisible();
        const link = await app.getClipboard();
        expect(link).toMatch(/^https:\/\/matrix\.to\/#\/!.+\?via=.+&dev\.hloth\.telement\.snapshot=mxc%3A%2F%2F/);
        const sharedRoomId = decodeURIComponent(new URL(link).hash.slice(2).split("?")[0]);

        // Sent from the shared pack, so it names the pack and its snapshot
        await sheet.getByRole("button", { name: "😄", exact: true }).click();
        await expect(sheet).not.toBeVisible();
        await expect(timelineSticker(page, "😄")).toHaveCount(2);
        await app.client.sendMessage(roomId, { msgtype: "m.text", body: link });

        const bobContext = await browser.newContext({ baseURL: new URL(page.url()).origin });
        const bobPage = await bobContext.newPage();
        await routeConfigJson(bobContext, homeserver.baseUrl, config);
        await populateLocalStorageWithCredentials(bobPage, bob);
        await bobPage.goto(`/#/room/${roomId}`);
        // A fresh session takes a while to sync
        await expect(timelineSticker(bobPage, "😄")).toHaveCount(2, { timeout: 30_000 });

        await timelineSticker(bobPage, "😄").first().click();
        const lone = bobPage.getByRole("dialog", { name: "Sticker" });
        await expect(lone.getByText("This pack isn't shared. Ask Alice to share it.")).toBeVisible();
        await lone.getByRole("button", { name: "Close" }).click();

        await timelineSticker(bobPage, "😄").last().click();
        const bobSheet = bobPage.getByRole("dialog", { name: "Test moods" });
        await expect(
            bobSheet.getByText("Later changes to the pack won't reach your copy.", { exact: false }),
        ).toBeVisible();
        await bobSheet.getByRole("button", { name: "Add 1 sticker" }).click();
        await expect(bobPage.getByText("Test moods has been added to your stickers.")).toBeVisible();

        await bobPage.locator(".mx_RoomView_MessageList").getByRole("link", { name: link }).click();
        await expect(bobSheet.getByRole("button", { name: "Remove 1 sticker" })).toBeVisible();
        await expect(bobPage).toHaveURL(new RegExp(`#/room/${roomId}$`));

        const { joined_rooms: joined } = await homeserver.csApi.request<{ joined_rooms: string[] }>(
            "GET",
            "/v3/joined_rooms",
            bob.accessToken,
        );
        expect(joined).toContain(roomId);
        expect(joined).not.toContain(sharedRoomId);
        await bobContext.close();
    });
});

test.describe("The drawer docked in the side pane", () => {
    test("docks, stays open after sending and from chat to chat until closed, and goes back above the composer", async ({
        page,
        app,
        user,
    }) => {
        test.setTimeout(120_000);
        const first = await app.client.createRoom({ name: "First chat" });
        const second = await app.client.createRoom({ name: "Second chat" });
        await app.viewRoomById(first);
        await createOneStickerPack(page, app);

        const emojiButton = app.getComposer().getByRole("button", { name: "Emoji" });
        await emojiButton.click();
        await page.getByRole("button", { name: "Keep on the side" }).click();
        const pane = page.locator(".mx_TelementComposerDrawerCard");
        await expect(pane.getByRole("heading", { name: "Stickers" })).toBeVisible();
        await expect(page.locator(".mx_TelementComposerDrawer_menu")).toHaveCount(0);
        await expect(emojiButton).toHaveAttribute("aria-expanded", "true");

        await pane.getByRole("button", { name: "😄", exact: true }).click();
        await expect(timelineSticker(page, "😄")).toHaveCount(1);
        await pane.getByRole("tab", { name: "Emoji" }).click();
        await expect(pane.getByRole("heading", { name: "Emoji" })).toBeVisible();
        await pane.getByRole("textbox", { name: "Search" }).fill("rocket");
        await pane.getByRole("gridcell").filter({ hasText: "🚀" }).first().click();
        await expect(app.getComposerField()).toHaveText("🚀");
        await expect(pane).toBeVisible();

        await app.viewRoomById(second);
        await expect(pane.getByRole("heading", { name: "Emoji" })).toBeVisible();
        // One pane at a time: room info takes its place, and the emoji button brings it back
        // The room's name is a Room info button too; the header's icon button is the last
        await page.locator(".mx_RoomHeader").getByRole("button", { name: "Room info" }).last().click();
        await expect(pane).toHaveCount(0);
        await emojiButton.click();
        await expect(pane).toBeVisible();

        await pane.getByRole("tab", { name: "Emoji" }).press("Escape");
        await expect(pane).toHaveCount(0);
        await expect(emojiButton).toBeFocused();
        await app.viewRoomById(first);
        await expect(app.getComposerField()).toBeVisible();
        await expect(pane).toHaveCount(0);

        await emojiButton.click();
        await pane.getByRole("button", { name: "Show above the composer" }).click();
        await expect(pane).toHaveCount(0);
        await emojiButton.click();
        await expect(
            page.locator(".mx_TelementComposerDrawer_menu").getByRole("tab", { name: "Stickers" }),
        ).toBeVisible();
    });
});
