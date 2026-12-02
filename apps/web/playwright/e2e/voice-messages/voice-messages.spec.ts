/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type Locator } from "@playwright/test";

import { test, expect } from "../../element-web-test";
import type { ElementAppPage } from "../../pages/ElementAppPage";
import { readSampleFile } from "../../sample-files";

test.use({ displayName: "Alice" });

/** An 8-second tone, sent as the composer sends a voice message. */
async function sendVoiceMessage(app: ElementAppPage, roomId: string): Promise<void> {
    const file = await readSampleFile("voice-8sec.ogg", null);
    const upload = await app.client.uploadContent(file, { name: "Voice message.ogg", type: "audio/ogg" });
    await app.client.sendEvent(roomId, null, "m.room.message", {
        "body": "Voice message.ogg",
        "msgtype": "m.audio",
        "url": upload.content_uri,
        "info": { mimetype: "audio/ogg", size: file.byteLength, duration: 8000 },
        "org.matrix.msc1767.audio": {
            duration: 8000,
            waveform: Array.from({ length: 40 }, (_, i) => 300 + (i % 4) * 200),
        },
        "org.matrix.msc3245.voice": {},
    });
}

/** How many seconds of the message its seek bar moves on in each second, over a second. */
function measureSpeed(tile: Locator): Promise<number> {
    return tile.getByRole("slider", { name: "Audio seek bar" }).evaluate(async (slider: HTMLInputElement) => {
        const durationSeconds = 8;
        const sample = (): { position: number; at: number } => ({
            position: Number(slider.value) * durationSeconds,
            at: performance.now(),
        });
        // Past the start, which waits for the audio to begin
        while (Number(slider.value) * durationSeconds < 0.3) await new Promise((resolve) => setTimeout(resolve, 20));
        const start = sample();
        await new Promise((resolve) => setTimeout(resolve, 1000));
        const end = sample();
        return (end.position - start.position) / ((end.at - start.at) / 1000);
    });
}

test.describe("Voice messages", () => {
    test("play faster from the speed pill beside their length, which the device remembers", async ({
        page,
        app,
        user,
    }) => {
        const roomId = await app.client.createRoom({ name: "Voice" });
        await app.viewRoomById(roomId);
        await sendVoiceMessage(app, roomId);
        const tile = page.locator(".mx_EventTile").filter({ has: page.locator(".mx_MVoiceMessageBody") });
        const pill = tile.getByRole("button", { name: /^Playback speed/ });
        await expect(tile.getByRole("button", { name: "Play", exact: true })).toBeEnabled();
        await expect(pill).toHaveAccessibleName("Playback speed: 1×");
        await expect(pill).toHaveText("1×");

        // A click moves it to 1.5×, which screen readers hear
        await pill.click();
        await expect(pill).toHaveAccessibleName("Playback speed: 1.5×");
        await expect(pill).toHaveText("1.5×");
        await expect(tile.getByRole("status").filter({ hasText: "Playback speed" })).toHaveText("Playback speed: 1.5×");

        // The message plays half as fast again: its seek bar and length keep up with it
        await tile.getByRole("button", { name: "Play", exact: true }).click();
        const speed = await measureSpeed(tile);
        expect(speed).toBeGreaterThan(1.25);
        expect(speed).toBeLessThan(1.8);
        await tile.getByRole("button", { name: "Pause", exact: true }).click();

        // The keyboard moves it on too, to 2×, 3× and back to 1×
        await pill.focus();
        await page.keyboard.press("Enter");
        await expect(pill).toHaveText("2×");
        await page.keyboard.press("Space");
        await expect(pill).toHaveText("3×");
        await page.keyboard.press("Enter");
        await expect(pill).toHaveText("1×");
        await expect(tile.getByRole("button", { name: "Play", exact: true })).toBeVisible();

        // This device remembers it
        await pill.click();
        await expect(pill).toHaveText("1.5×");
        await page.reload();
        // The reloaded app syncs and downloads the message again
        await expect(
            page
                .locator(".mx_EventTile")
                .filter({ has: page.locator(".mx_MVoiceMessageBody") })
                .getByRole("button", { name: "Playback speed: 1.5×" }),
        ).toBeVisible({ timeout: 30_000 });
    });
});
