/*
Copyright 2025 New Vector Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import { type Locator, type Page } from "@playwright/test";

import { test, expect, getMessageClip } from "../../element-web-test";
import { getSampleFilePath, readSampleFileSync } from "../../sample-files";
import { Layout } from "../../../src/settings/enums/Layout";
import { SettingLevel } from "../../../src/settings/SettingLevel";

const screenshotOptions = (page: Page) => ({
    // Hide the jump to bottom button in the timeline to avoid flakiness
    // Exclude timestamp and read marker from snapshot
    css: `
        .mx_MessageTimestamp {
            visibility: hidden;
        }
        .mx_JumpToBottomButton {
            display: none !important;
        }
        .mx_TopUnreadMessagesBar, .mx_MessagePanel_myReadMarker {
            display: none !important;
        }
    `,
});

/** The last tile once it shows `text` and has been sent, as a clip measured any earlier keeps the wrong size */
async function getSentTile(page: Page, text: string): Promise<Locator> {
    const tile = page.locator(".mx_EventTile").last();
    await expect(tile).toContainText(text);
    await expect(tile.getByRole("img", { name: /^(Sent|Read)$/ })).toBeVisible();
    return tile;
}

const IMAGE_FILE = readSampleFileSync("element.png", null);

test.describe("Custom Component API", () => {
    test.use({
        displayName: "Manny",
        config: {
            modules: ["/modules/custom-component-module.js"],
        },
        page: async ({ page }, use) => {
            await page.route("/modules/custom-component-module.js", async (route) => {
                await route.fulfill({ path: getSampleFilePath("custom-component-module.js") });
            });
            await use(page);
        },
        room: async ({ page, app, user, bot }, use) => {
            const roomId = await app.client.createRoom({ name: "TestRoom" });
            await use({ roomId });
        },
    });
    test.describe("basic functionality", () => {
        test(
            "should replace the render method of a textual event",
            { tag: "@screenshot" },
            async ({ page, room, app }) => {
                await app.viewRoomById(room.roomId);
                await app.client.sendMessage(room.roomId, "Simple message");
                const tile = await getSentTile(page, "Custom text for Simple message");
                await expect(page).toMatchScreenshot("custom-component-tile.png", {
                    ...screenshotOptions(page),
                    clip: await getMessageClip(tile),
                });
            },
        );
        test(
            "should fall through if one module does not render a component",
            { tag: "@screenshot" },
            async ({ page, room, app }) => {
                await app.viewRoomById(room.roomId);
                await app.client.sendMessage(room.roomId, "Fall through here");
                const tile = await getSentTile(page, "Fallthrough text for Fall through here");
                await expect(page).toMatchScreenshot("custom-component-tile-fall-through.png", {
                    ...screenshotOptions(page),
                    clip: await getMessageClip(tile),
                });
            },
        );
        test(
            "should render the original content of a textual event conditionally",
            { tag: "@screenshot" },
            async ({ page, room, app }) => {
                await app.viewRoomById(room.roomId);
                await app.client.sendMessage(room.roomId, "Do not replace me");
                const tile = await getSentTile(page, "Do not replace me");
                await expect(page).toMatchScreenshot("custom-component-tile-original.png", {
                    ...screenshotOptions(page),
                    clip: await getMessageClip(tile),
                });
            },
        );
        test("should disallow editing when the allowEditingEvent hint is set to false", async ({ page, room, app }) => {
            await app.viewRoomById(room.roomId);
            await app.client.sendMessage(room.roomId, "Do not show edits");
            await page.getByRole("main").getByText("Do not show edits").click({ button: "right" });
            await expect(page.getByRole("menuitem", { name: "Reply", exact: true })).toBeVisible();
            await expect(page.getByRole("menuitem", { name: "Edit" })).not.toBeVisible();
        });
        test("should disallow downloading media when the allowDownloading hint is set to false", async ({
            page,
            room,
            app,
        }) => {
            await app.viewRoomById(room.roomId);
            await app.viewRoomById(room.roomId);
            const upload = await app.client.uploadContent(IMAGE_FILE, { name: "bad.png", type: "image/png" });
            await app.client.sendEvent(room.roomId, null, "m.room.message", {
                msgtype: "m.image",
                body: "bad.png",
                url: upload.content_uri,
            });

            await app.timeline.scrollToBottom();
            const imgTile = page.locator(".mx_ImageBody").first();
            await expect(imgTile).toBeVisible();
            const image = imgTile.getByRole("img", { name: "bad.png" });
            await expect(image).toBeVisible();
            await imgTile.click({ button: "right" });
            await expect(page.getByRole("menuitem", { name: "Reply", exact: true })).toBeVisible();
            await expect(page.getByRole("menuitem", { name: "Save as…" })).not.toBeVisible();
            await page.keyboard.press("Escape");
            await image.click();
            const imageView = page.getByLabel("Image view");
            await expect(imageView).toBeVisible();
            await expect(imageView.getByLabel("Save as…")).not.toBeVisible();
        });
        test("should allow downloading media when the allowDownloading hint is set to true", async ({
            page,
            room,
            app,
        }) => {
            await app.viewRoomById(room.roomId);
            await app.viewRoomById(room.roomId);
            const upload = await app.client.uploadContent(IMAGE_FILE, { name: "good.png", type: "image/png" });
            await app.client.sendEvent(room.roomId, null, "m.room.message", {
                msgtype: "m.image",
                body: "good.png",
                url: upload.content_uri,
            });

            await app.timeline.scrollToBottom();
            const imgTile = page.locator(".mx_ImageBody").first();
            await expect(imgTile).toBeVisible();
            const image = imgTile.getByRole("img", { name: "good.png" });
            await expect(image).toBeVisible();
            await imgTile.click({ button: "right" });
            await expect(page.getByRole("menuitem", { name: "Save as…" })).toBeVisible();
            await page.keyboard.press("Escape");
            await image.click();
            const imageView = page.getByLabel("Image view");
            await expect(imageView).toBeVisible();
            await expect(imageView.getByLabel("Save as…")).toBeVisible();
        });
        test("should hide sender profile when the renderAsInfoMessage hint is set to true", async ({
            page,
            room,
            app,
        }) => {
            await app.viewRoomById(room.roomId);
            await app.viewRoomById(room.roomId);
            await app.client.sendMessage(room.roomId, "Render as informational message");

            await app.timeline.scrollToBottom();
            const eventTile = page.locator(".mx_EventTile").filter({ hasText: "Render as informational message" });
            await expect(eventTile).toHaveCount(1);
            await expect(eventTile.getByTestId("event-tile-slot-sender")).toHaveCount(0);
            await expect(eventTile.getByTestId("event-tile-slot-avatar")).toBeVisible();
            await expect(eventTile.getByText("Render as informational message")).toBeVisible();
        });
        test(
            "should render formatted informational text at the size of a name-change event",
            { tag: "@screenshot" },
            async ({ page, room, app, user }) => {
                await app.viewRoomById(room.roomId);
                const formattedEvent = await app.client.sendMessage(room.roomId, {
                    msgtype: "m.notice",
                    body: "Render as **informational** message",
                    format: "org.matrix.custom.html",
                    formatted_body: "Render as <strong>informational</strong> message",
                });
                const nameChange = await app.client.sendStateEvent(
                    room.roomId,
                    "m.room.member",
                    { membership: "join", displayname: "Manny Renamed" },
                    user.userId,
                );

                await app.timeline.scrollToBottom();
                const nameChangeTile = page.locator(`[data-event-id="${nameChange.event_id}"]`);
                const formattedTile = page.locator(`[data-event-id="${formattedEvent.event_id}"]`);
                const nameChangeBody = nameChangeTile.getByTestId("event-tile-slot-body").locator(".mx_TextualEvent");
                const formattedBody = formattedTile.getByTestId("event-tile-slot-body").locator(".mx_EventTile_body");

                await expect(nameChangeBody).toContainText("display name to Manny Renamed");
                await expect(formattedBody).toBeVisible();
                await expect(formattedBody.locator("strong")).toHaveText("informational");
                await expect(nameChangeTile.getByTestId("event-tile-slot-sender")).toHaveCount(0);
                await expect(formattedTile.getByTestId("event-tile-slot-sender")).toHaveCount(0);
                await expect(formattedBody).toHaveClass(/markdown-body/);

                // Compare with a standard informational event instead of hard-coding its CSS values.
                // Verify that the styling of the informational event matches that of a name change event.
                const nameChangeTypography = await nameChangeBody.evaluate((element) => {
                    const style = getComputedStyle(element);
                    return { fontSize: style.fontSize, letterSpacing: style.letterSpacing };
                });
                await expect(formattedBody).toHaveCSS("font-size", nameChangeTypography.fontSize);
                await expect(formattedBody).toHaveCSS("letter-spacing", nameChangeTypography.letterSpacing);

                await page.mouse.move(0, 0);
                await expect(page.locator(".mx_RoomView_timeline")).toMatchScreenshot(
                    "informational-markdown-typography.png",
                    screenshotOptions(page),
                );
            },
        );
        test("should group custom messages without the informational hint", async ({ page, room, app }) => {
            await app.viewRoomById(room.roomId);
            for (let i = 1; i <= 3; i++) {
                await app.client.sendEvent(room.roomId, null, "m.room.message", {
                    "msgtype": "m.text",
                    "body": `Grouped alpha ${i}`,
                    "org.example.group": "alpha",
                });
            }

            await app.timeline.scrollToBottom();
            await expect(page.getByText(/Module grouped alpha: 3 messages/)).toBeVisible();
            await page.getByRole("button", { name: "Expand" }).last().click();
            await expect(page.getByText("Grouped alpha 1", { exact: true })).toBeVisible();
            await expect(page.getByText("Grouped alpha 2", { exact: true })).toBeVisible();
            await expect(page.getByText("Grouped alpha 3", { exact: true })).toBeVisible();
        });
        test("should keep informational-only messages outside custom summaries", async ({ page, room, app }) => {
            await app.viewRoomById(room.roomId);
            for (const group of ["alpha", "beta"]) {
                for (let i = 1; i <= 3; i++) {
                    await app.client.sendEvent(room.roomId, null, "m.room.message", {
                        "msgtype": "m.text",
                        "body": `Grouped ${group} ${i}`,
                        "org.example.group": group,
                    });
                }
            }
            await app.client.sendMessage(room.roomId, "Render as informational message");

            await app.timeline.scrollToBottom();
            await expect(
                page.getByText(/Module grouped alpha: 3 messages.*Module grouped beta: 3 messages/),
            ).toBeVisible();
            await expect(page.getByRole("main").getByText("Render as informational message")).toBeVisible();
        });
        test("should hide sender profile when the renderSenderProfile hint is set to false", async ({
            page,
            room,
            app,
        }) => {
            // Your own bubbles never show your name and avatar
            await app.settings.setValue("layout", null, SettingLevel.DEVICE, Layout.Group);
            await app.viewRoomById(room.roomId);
            await app.viewRoomById(room.roomId);
            await app.client.sendMessage(room.roomId, "Render without sender profile");

            await app.timeline.scrollToBottom();
            const eventTile = page.locator(".mx_EventTile").last();
            await expect(eventTile.getByRole("button", { name: "View sender profile" })).not.toBeVisible();
            await expect(eventTile.getByTestId("event-tile-slot-sender")).toHaveCount(0);
            await expect(eventTile.getByTestId("event-tile-slot-avatar")).toBeVisible();
            await expect(eventTile.getByText("Render without sender profile")).toBeVisible();
        });
        test(
            "should render the next registered component if the filter function throws",
            { tag: "@screenshot" },
            async ({ page, room, app }) => {
                await app.viewRoomById(room.roomId);
                await app.client.sendMessage(room.roomId, "Crash the filter!");
                const tile = await getSentTile(page, "Custom text for Crash the filter!");
                await expect(page).toMatchScreenshot("custom-component-crash-handle-filter.png", {
                    ...screenshotOptions(page),
                    clip: await getMessageClip(tile),
                });
            },
        );
        test(
            "should render original component if the render function throws",
            { tag: "@screenshot" },
            async ({ page, room, app }) => {
                await app.viewRoomById(room.roomId);
                await app.client.sendMessage(room.roomId, "Crash the renderer!");
                const tile = await getSentTile(page, "Crash the renderer!");
                await expect(page).toMatchScreenshot("custom-component-crash-handle-renderer.png", {
                    ...screenshotOptions(page),
                    clip: await getMessageClip(tile),
                });
            },
        );
    });
});
