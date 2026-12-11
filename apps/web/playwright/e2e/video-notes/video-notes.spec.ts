/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { copyFileSync, readFileSync } from "node:fs";
import { type Locator, type Page } from "@playwright/test";
import { populateLocalStorageWithCredentials, routeConfigJson } from "@element-hq/element-web-playwright-common";

import { test, expect } from "../../element-web-test";
import { getSampleFilePath, readSampleFile } from "../../sample-files";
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

    test("asks over the camera whether to discard a locked recording", async ({ page, app, user }) => {
        const roomId = await app.client.createRoom({ name: "Notes" });
        await app.viewRoomById(roomId);
        const composer = app.getComposer();
        await composer.getByRole("button", { name: "Voice message" }).click();
        // Dialogs shown before put their layer in the page before the camera's
        await app.settings.openUserSettings("Account");
        await app.settings.closeDialog();

        const centre = await pressRecordButton(page, composer.getByRole("button", { name: "Video message" }));
        await expect(composer.getByText(/^0:0[1-9],\d\d$/)).toBeVisible({ timeout: 30_000 });
        await page.mouse.move(centre.x, centre.y - 110, { steps: 10 });
        await page.mouse.up();
        const camera = page.getByRole("img", { name: "Camera preview" });
        const box = (await camera.boundingBox())!;
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

        const dialog = page.getByRole("dialog", { name: "Discard this video message?" });
        await expect(dialog).toBeVisible();
        // Nothing of the camera, which lets clicks through otherwise, is in front of the dialog
        await page.addStyleTag({ content: ".mx_VideoNoteCamera { pointer-events: auto !important; }" });
        const covered = await dialog.evaluate((element) => {
            const { left, top, width, height } = element.getBoundingClientRect();
            const steps = [0.1, 0.3, 0.5, 0.7, 0.9];
            return steps.some((x) =>
                steps.some((y) =>
                    document.elementFromPoint(left + width * x, top + height * y)?.closest(".mx_VideoNoteCamera"),
                ),
            );
        });
        expect(covered).toBe(false);
        await dialog.getByRole("button", { name: "Discard" }).click();

        await expect(camera).not.toBeVisible();
        await expect(notes(page)).toHaveCount(0);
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

    test("switches between voice and video from the keyboard, and lists the shortcut in Settings", async ({
        page,
        app,
        user,
    }) => {
        const roomId = await app.client.createRoom({ name: "Notes" });
        await app.viewRoomById(roomId);
        const composer = app.getComposer();

        // The arrow keys on the focused button switch, and say how to record
        await composer.getByRole("button", { name: "Voice message" }).focus();
        await page.keyboard.press("ArrowRight");
        await expect(composer.getByRole("button", { name: "Video message" })).toBeFocused();
        await expect(page.getByRole("tooltip")).toHaveText(
            "Press Enter to record video. Press an arrow key to switch to voice.",
        );
        await expect(composer.getByRole("status").filter({ hasText: "Press Enter to record video." })).toBeAttached();
        await page.keyboard.press("ArrowLeft");
        await expect(composer.getByRole("button", { name: "Voice message" })).toBeFocused();

        // The room's shortcut switches from the message field, which keeps the focus and types nothing
        const field = composer.getByRole("textbox");
        await field.focus();
        await page.keyboard.press("ControlOrMeta+Alt+KeyV");
        await expect(composer.getByRole("button", { name: "Video message" })).toBeVisible();
        await expect(composer.getByRole("status").filter({ hasText: "Switched to video messages" })).toBeAttached();
        await expect(field).toBeFocused();
        await expect(field).toHaveText("");

        const tab = await app.settings.openUserSettings("Keyboard");
        await expect(tab.getByText("Switch between voice and video messages")).toBeVisible();
    });

    test("says to hold longer when the button is let go before anything was recorded, once for quick presses", async ({
        page,
        app,
        user,
    }) => {
        const roomId = await app.client.createRoom({ name: "Notes" });
        await app.viewRoomById(roomId);
        const composer = app.getComposer();
        await composer.getByRole("button", { name: "Voice message" }).click();
        const button = composer.getByRole("button", { name: "Video message" });

        // Let go as soon as the press becomes a hold, while the camera warms up
        for (let i = 0; i < 3; i++) {
            await pressRecordButton(page, button);
            await expect(composer.getByText("Slide to cancel")).toBeVisible();
            await page.mouse.up();
            await expect(button).toBeVisible();
        }

        await expect(page.getByRole("alert").getByText("Hold longer to record")).toBeVisible();
        await expect(page.locator(".mx_NonUrgentToastContainer_toast")).toHaveCount(1);
        await expect(notes(page)).toHaveCount(0);
    });

    test("shows a note in the pinned messages card at 150px, as pictures are there", async ({ page, app, user }) => {
        const roomId = await app.client.createRoom({ name: "Notes" });
        await app.viewRoomById(roomId);
        const { content_uri: picture } = await app.client.uploadContent(readFileSync(getSampleFilePath("riot.png")), {
            type: "image/png",
        });
        const { event_id: noteId } = await app.client.sendMessage(roomId, {
            "msgtype": "m.video",
            "body": "Video message.mp4",
            "url": picture,
            "org.interferolog.circle": true,
            "info": {
                mimetype: "video/mp4",
                w: 512,
                h: 512,
                duration: 3000,
                thumbnail_url: picture,
                thumbnail_info: { mimetype: "image/png", w: 512, h: 512 },
            },
        });
        await app.client.sendStateEvent(roomId, "m.room.pinned_events", { pinned: [noteId] });
        await expect(notes(page)).toHaveCount(1);
        expect(await width(notes(page))).toBe(280);

        const panel = await app.openRoomInfoPanel();
        await panel.getByRole("menuitem", { name: "Pinned messages" }).click();
        const pinned = panel.locator(".mx_PinnedEventTile .mx_VideoNoteBody");
        await expect(pinned).toBeVisible();
        expect(await width(pinned)).toBe(150);
        await expect(pinned.getByText("0:03")).toBeVisible();
    });

    test("plays a note faster from the speed pill beside its length, at the speed voice messages share", async ({
        page,
        app,
        user,
    }) => {
        const roomId = await app.client.createRoom({ name: "Notes" });
        await app.viewRoomById(roomId);
        const file = await readSampleFile("5secvid.webm", null);
        const upload = await app.client.uploadContent(file, { name: "Video message.webm", type: "video/webm" });
        await app.client.sendEvent(roomId, null, "m.room.message", {
            "msgtype": "m.video",
            "body": "Video message.webm",
            "url": upload.content_uri,
            "info": { mimetype: "video/webm", w: 512, h: 512, duration: 5000, size: file.byteLength },
            "org.interferolog.circle": true,
        });
        const note = notes(page);
        await expect(note).toHaveCount(1);

        // Only a note playing with sound shows the pill, beside its length
        await expect(note.getByRole("button", { name: /^Playback speed/ })).toHaveCount(0);
        await note.getByRole("button", { name: "Play video message" }).click();
        const pill = note.getByRole("button", { name: /^Playback speed/ });
        await expect(pill).toHaveAccessibleName("Playback speed: 1×");

        await pill.click();
        await expect(pill).toHaveText("1.5×");
        const video = note.locator("video");
        expect(
            await video.evaluate((element: HTMLVideoElement) => [element.playbackRate, element.preservesPitch]),
        ).toEqual([1.5, true]);
        const speed = await video.evaluate(async (element: HTMLVideoElement) => {
            while (element.currentTime < 0.3) await new Promise((resolve) => setTimeout(resolve, 20));
            const start = { position: element.currentTime, at: performance.now() };
            await new Promise((resolve) => setTimeout(resolve, 1000));
            return (element.currentTime - start.position) / ((performance.now() - start.at) / 1000);
        });
        expect(speed).toBeGreaterThan(1.25);
        expect(speed).toBeLessThan(1.8);

        // Voice messages play at it too, as this device remembers
        expect(
            await page.evaluate(
                () => JSON.parse(localStorage.getItem("mx_local_settings")!)["VoiceMessages.playbackSpeed"],
            ),
        ).toBe(1.5);
    });
});
