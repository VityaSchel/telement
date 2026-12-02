/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type Locator, type Page } from "@playwright/test";

import { SettingLevel } from "../../../src/settings/SettingLevel";
import { test, expect } from "../../element-web-test";

/** A fingerprint of the gradient the wallpaper shows, read from the canvas of its version for the current theme. */
function gradientFingerprint(wallpaper: Locator): Promise<number> {
    return wallpaper.evaluate((layer) => {
        const look = [...layer.children].find((child) => getComputedStyle(child).display !== "none")!;
        const { data } = look.querySelector("canvas")!.getContext("2d")!.getImageData(0, 0, 64, 64);
        let fingerprint = 0;
        for (let i = 0; i < data.length; i += 7) fingerprint = (fingerprint * 31 + data[i]) >>> 0;
        return fingerprint;
    });
}

/** Waits for the gradient to stop moving, and returns where it settled. */
async function settledGradient(page: Page, wallpaper: Locator): Promise<number> {
    let previous = await gradientFingerprint(wallpaper);
    for (;;) {
        await page.waitForTimeout(300);
        const current = await gradientFingerprint(wallpaper);
        if (current === previous) return current;
        previous = current;
    }
}

test.describe("Chat wallpapers", () => {
    test.use({
        displayName: "Alice",
        botCreateOpts: { displayName: "Bob", autoAcceptInvites: true },
    });

    test.beforeEach(async ({ page }) => {
        await page.addInitScript(() => {
            window.localStorage.setItem("mx_lhs_size", "0");
        });
    });

    test(
        "are off until one is chosen in Settings, and then drawn behind the room and its threads",
        { tag: "@screenshot" },
        async ({ page, app, bot }) => {
            const roomId = await app.client.createRoom({ name: "Cover review" });
            await app.client.inviteUser(roomId, bot.credentials!.userId);
            await bot.joinRoom(roomId);
            await page.goto(`/#/room/${roomId}`);

            const { event_id: rootId } = await bot.sendMessage(roomId, "Two versions so far. Which one do you like?");
            await bot.sendMessage(roomId, "The lake has so much depth", rootId);
            await app.client.sendMessage(roomId, { msgtype: "m.text", body: "Lake for me too" });

            const room = page.locator(".mx_RoomView_timeline");
            await expect(room.getByText("Lake for me too")).toBeVisible();
            await expect(page.getByTestId("chat-wallpaper")).toHaveCount(0);

            const tab = await app.settings.openUserSettings("Appearance");
            const picker = tab.getByRole("radiogroup", { name: "Chat wallpaper" });
            await expect(picker.getByRole("radio", { name: "None" })).toBeChecked();
            await picker.getByText("Blue", { exact: true }).click();
            await expect(picker.getByRole("radio", { name: "Blue" })).toBeChecked();
            await app.settings.closeDialog();

            await expect(room.locator(":scope > [data-tl-wallpaper='gradient']")).toBeVisible();
            await page.getByTestId("thread-summary").click();
            const thread = page.locator(".mx_ThreadView_timelinePanelWrapper");
            await expect(thread.getByText("The lake has so much depth")).toBeVisible();
            await expect(thread.locator(":scope > [data-tl-wallpaper='gradient']")).toBeVisible();

            // The letter avatars' colors come from the random IDs of the room and the users
            await expect(page.locator(".mx_MainSplit")).toMatchScreenshot("wallpaper-room-and-thread.png", {
                css: ".mx_MessageTimestamp { visibility: hidden; }",
                mask: [page.locator(".mx_MainSplit :is(.mx_BaseAvatar, [class*='_avatar-imageless_'])")],
            });
        },
    );

    test("moves its gradient one step when you send a message", async ({ page, app, user }) => {
        const roomId = await app.client.createRoom({ name: "Steps" });
        await page.goto(`/#/room/${roomId}`);
        await app.settings.setValue("ChatWallpaper.preset", null, SettingLevel.DEVICE, "blue");
        const wallpaper = page.locator(".mx_RoomView_timeline > [data-tl-wallpaper]");
        await expect(wallpaper).toBeVisible();
        const before = await settledGradient(page, wallpaper);

        await app.getComposer().getByRole("textbox").fill("Hello");
        await app.getComposer().getByRole("textbox").press("Enter");
        await expect(page.locator(".mx_RoomView_timeline").getByText("Hello")).toBeVisible();

        const after = await settledGradient(page, wallpaper);
        expect(after).not.toBe(before);
        // It is still between messages
        await page.waitForTimeout(1000);
        expect(await gradientFingerprint(wallpaper)).toBe(after);
    });
});
