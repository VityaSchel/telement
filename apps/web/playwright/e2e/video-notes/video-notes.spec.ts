/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { copyFileSync } from "node:fs";
import { type Locator, type Page } from "@playwright/test";
import { populateLocalStorageWithCredentials, routeConfigJson } from "@element-hq/element-web-playwright-common";

import { test, expect } from "../../element-web-test";
import { getSampleFilePath } from "../../sample-files";
import { getRoomList } from "../left-panel/room-list-panel/utils";

/**
 * Chromium's fake camera shows this still scene, so that screenshots don't move. It is copied to /tmp, which the
 * browser in Docker that takes the Linux screenshots shares with this machine.
 */
const CAMERA = "/tmp/telement-video-note-camera.mjpeg";
copyFileSync(getSampleFilePath("video-note-camera.mjpeg"), CAMERA);

test.use({
    displayName: "Alice",
    permissions: ["clipboard-write", "clipboard-read", "microphone", "camera"],
    launchOptions: {
        args: [
            "--use-fake-ui-for-media-stream",
            "--use-fake-device-for-media-stream",
            "--mute-audio",
            `--use-file-for-fake-video-capture=${CAMERA}`,
        ],
    },
});

/**
 * What changes from one run to the next while recording: the length, the ring filling, the microphone's pulse, the
 * camera's picture, which the browser in Docker may not get from the file, the timeline's times, and the header's
 * avatars, whose colours follow the room's and the users' random IDs.
 */
const MOVING_PARTS = `
    .mx_RecordingRow [class*="time"], [class*="ringValue"], [class*="level"],
    [aria-label="Camera preview"] video, .mx_RoomView_MessageList, .mx_RoomHeader { visibility: hidden !important; }
`;

/** The room's video notes. */
function notes(page: Page): Locator {
    return page.locator(".mx_RoomView_MessageList .mx_VideoNoteBody");
}

async function width(locator: Locator): Promise<number> {
    return locator.evaluate((element) => Math.round(element.getBoundingClientRect().width));
}

/** Presses the record button and keeps it down, where the pointer is still on the page when this returns. */
async function pressRecordButton(page: Page, button: Locator): Promise<{ x: number; y: number }> {
    const box = (await button.boundingBox())!;
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(centre.x, centre.y);
    await page.mouse.down();
    return centre;
}

test.describe("Video messages", () => {
    test(
        "records a note by holding the record button, which another user sees as a circle and plays",
        { tag: "@screenshot" },
        async ({ page, app, user, homeserver, browser, config }) => {
            // Two Element Web sessions and an upload: beyond the default budget
            test.setTimeout(180_000);

            const bob = await homeserver.registerUser("bob-notes", "password", "Bob");
            const roomId = await app.client.createRoom({ name: "Notes", invite: [bob.userId] });
            await homeserver.csApi.request("POST", `/v3/join/${roomId}`, bob.accessToken, {});
            await app.viewRoomById(roomId);
            const composer = app.getComposer();

            // A click switches the microphone to the camera, and says how to record
            await composer.getByRole("button", { name: "Voice message" }).click();
            const button = composer.getByRole("button", { name: "Video message" });
            await expect(button).toBeVisible();
            await expect(page.getByRole("tooltip")).toHaveText("Hold to record video. Click to switch to voice.");

            // Holding records, showing the camera over the chat
            await pressRecordButton(page, button);
            await expect(page.getByRole("img", { name: "Camera preview" })).toBeVisible();
            await expect(composer.getByText("Slide to cancel")).toBeVisible();
            await expect(composer.getByText(/^0:0[3-9],\d\d$/)).toBeVisible({ timeout: 30_000 });
            await expect(page.locator(".mx_RoomView")).toMatchScreenshot("recording.png", { css: MOVING_PARTS });

            // Letting go sends it, as a 280px circle
            await page.mouse.up();
            await expect(page.getByRole("img", { name: "Camera preview" })).not.toBeVisible();
            await expect(notes(page)).toHaveCount(1);
            await expect(notes(page).getByRole("button", { name: "Cancel sending" })).toHaveCount(0, {
                timeout: 30_000,
            });
            expect(await width(notes(page))).toBe(280);
            await expect(getRoomList(page).getByText("Video message")).toBeVisible();

            // Bob sees it as a circle and plays it, and it grows
            const bobContext = await browser.newContext({ baseURL: new URL(page.url()).origin });
            const bobPage = await bobContext.newPage();
            await routeConfigJson(bobContext, homeserver.baseUrl, config);
            await populateLocalStorageWithCredentials(bobPage, bob);
            await bobPage.goto(`/#/room/${roomId}`);
            // A fresh session takes a while to sync
            await expect(notes(bobPage)).toHaveCount(1, { timeout: 60_000 });
            await expect(getRoomList(bobPage).getByText("Alice: Video message")).toBeVisible();
            const content = await bobPage.evaluate((id) => {
                const room = window.mxMatrixClientPeg.get()!.getRoom(id)!;
                const event = room
                    .getLiveTimeline()
                    .getEvents()
                    .find((candidate) => candidate.getContent().msgtype === "m.video");
                return event?.getContent();
            }, roomId);
            expect(content).toMatchObject({
                "msgtype": "m.video",
                "body": "Video message.mp4",
                "org.interferolog.circle": true,
                "url": expect.stringMatching(/^mxc:\/\//),
                "info": {
                    mimetype: "video/mp4",
                    w: 512,
                    h: 512,
                    thumbnail_url: expect.stringMatching(/^mxc:\/\//),
                    thumbnail_info: { mimetype: "image/jpeg", w: 512, h: 512 },
                },
            });
            expect(content!.info.duration).toBeGreaterThan(2500);
            expect(content!.info.size).toBeGreaterThan(1000);

            const bobNote = notes(bobPage);
            expect(await width(bobNote)).toBe(280);
            await bobNote.getByRole("button", { name: "Play video message" }).click();
            await expect(bobNote.getByRole("button", { name: "Pause video message" })).toBeVisible();
            await expect.poll(() => width(bobNote)).toBe(360);
            await bobContext.close();
        },
    );

    test("locks a recording dragged up, which the round button then sends", async ({ page, app, user }) => {
        const roomId = await app.client.createRoom({ name: "Notes" });
        await app.viewRoomById(roomId);
        const composer = app.getComposer();
        await composer.getByRole("button", { name: "Voice message" }).click();

        const centre = await pressRecordButton(page, composer.getByRole("button", { name: "Video message" }));
        await expect(composer.getByText(/^0:0[1-9],\d\d$/)).toBeVisible({ timeout: 30_000 });
        await page.mouse.move(centre.x, centre.y - 110, { steps: 10 });
        await page.mouse.up();

        await expect(composer.getByText("Click outside of circle to cancel")).toBeVisible();
        await page.getByRole("button", { name: "Send video message" }).click();
        await expect(notes(page)).toHaveCount(1);
    });

    test("cancels a recording dragged left", async ({ page, app, user }) => {
        const roomId = await app.client.createRoom({ name: "Notes" });
        await app.viewRoomById(roomId);
        const composer = app.getComposer();
        await composer.getByRole("button", { name: "Voice message" }).click();

        const centre = await pressRecordButton(page, composer.getByRole("button", { name: "Video message" }));
        await expect(composer.getByText(/^0:0[1-9],\d\d$/)).toBeVisible({ timeout: 30_000 });
        await page.mouse.move(centre.x - 130, centre.y, { steps: 10 });
        await page.mouse.up();

        await expect(page.getByRole("img", { name: "Camera preview" })).not.toBeVisible();
        await expect(composer.getByRole("button", { name: "Video message" })).toBeVisible();
        await expect(notes(page)).toHaveCount(0);
    });

    test("records from the keyboard: Enter starts a locked recording and sends it, Escape cancels", async ({
        page,
        app,
        user,
    }) => {
        const roomId = await app.client.createRoom({ name: "Notes" });
        await app.viewRoomById(roomId);
        const composer = app.getComposer();
        await composer.getByRole("button", { name: "Voice message" }).click();
        const button = composer.getByRole("button", { name: "Video message" });

        await button.focus();
        await page.keyboard.press("Enter");
        await expect(composer.getByText(/^0:0[1-9],\d\d$/)).toBeVisible({ timeout: 30_000 });
        await page.keyboard.press("Escape");
        await expect(page.getByRole("img", { name: "Camera preview" })).not.toBeVisible();

        await button.focus();
        await page.keyboard.press("Enter");
        await expect(composer.getByText(/^0:0[1-9],\d\d$/)).toBeVisible({ timeout: 30_000 });
        await page.keyboard.press("Enter");
        await expect(notes(page)).toHaveCount(1);
    });
});
