/*
 * Copyright 2024 New Vector Ltd.
 * Copyright 2024 The Matrix.org Foundation C.I.C.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import { type Locator } from "@playwright/test";

import { test, expect } from "../../../element-web-test";

test.describe("Roles & Permissions room settings tab", () => {
    const roomName = "Test room";

    test.use({
        displayName: "Alice",
    });

    let settings: Locator;

    test.beforeEach(async ({ user, app }) => {
        await app.client.createRoom({ name: roomName, room_version: "11" });
        await app.viewRoomByName(roomName);
        settings = await app.settings.openRoomSettings("Roles & permissions");
    });

    test("should be able to change the role of a user", async ({ page, app, user, axe }) => {
        const privilegedUserSection = settings.locator(".mx_SettingsFieldset").first();
        const userRow = privilegedUserSection.getByRole("button", { name: user.userId });

        // Alice is admin (100)
        await expect(userRow).toContainText("Admin");
        await userRow.click();
        await expect(page.getByRole("menuitemradio", { name: "Admin" })).toBeChecked();

        // Change the role of Alice to Moderator (50)
        await page.getByRole("menuitemradio", { name: "Moderator" }).click();

        // Should display a modal to warn that we are demoting the only admin user
        const modal = page.locator(".mx_Dialog", {
            hasText: "Demote yourself?",
        });
        await expect(modal).toBeVisible();

        // Click on the demote button in the modal, which applies the role
        const respPromise = page.waitForRequest("**/state/**");
        await modal.getByRole("button", { name: "Demote" }).click();
        await respPromise;
        // A moderator can't change roles, so the row stops being a button once the server has applied the change
        await expect(userRow).not.toBeVisible();
        const moderatorRole = privilegedUserSection.getByText("Moderator", { exact: true });
        await expect(moderatorRole).toBeVisible();

        // Reload and check Alice is still Moderator (50)
        await page.reload();
        // The room info pane may reopen with the room, so open the settings from the room's avatar
        await page.locator(".mx_RoomHeader").getByRole("button", { name: "Open room settings" }).click();
        await app.settings.switchTab("Roles & permissions");
        await expect(moderatorRole).toBeVisible();

        // XXX: a moderator has no controls here, so the keyboard can't reach the tab to scroll it
        axe.disableRules("scrollable-region-focusable");
        await expect(axe).toHaveNoViolations();
    });
});
