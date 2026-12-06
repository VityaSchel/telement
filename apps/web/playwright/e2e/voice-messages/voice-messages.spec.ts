/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type Locator, type Page } from "@playwright/test";

import { test, expect } from "../../element-web-test";
import type { Client } from "../../pages/client";
import type { Bot } from "../../pages/bot";
import type { ElementAppPage } from "../../pages/ElementAppPage";
import { readSampleFile } from "../../sample-files";

test.use({ displayName: "Alice" });

/**
 * A tone, sent as the composer sends a voice message: 8 seconds long, or 30 for tests that do more while it plays.
 * @returns the message's event ID.
 */
async function sendVoiceMessage(client: Client, roomId: string, seconds: 8 | 30 = 8): Promise<string> {
    const file = await readSampleFile(`voice-${seconds}sec.ogg`, null);
    const upload = await client.uploadContent(file, { name: "Voice message.ogg", type: "audio/ogg" });
    const { event_id: eventId } = await client.sendEvent(roomId, null, "m.room.message", {
        "body": "Voice message.ogg",
        "msgtype": "m.audio",
        "url": upload.content_uri,
        "info": { mimetype: "audio/ogg", size: file.byteLength, duration: seconds * 1000 },
        "org.matrix.msc1767.audio": {
            duration: seconds * 1000,
            waveform: Array.from({ length: 40 }, (_, i) => 300 + (i % 4) * 200),
        },
        "org.matrix.msc3245.voice": {},
    });
    return eventId;
}

/** Where a voice message's seek bar is, as a share of its length. */
function seekBarValue(player: Locator): Promise<number> {
    return player
        .getByRole("slider", { name: "Audio seek bar" })
        .evaluate((slider: HTMLInputElement) => Number(slider.value));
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
        await sendVoiceMessage(app.client, roomId);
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

    test.describe("keep playing while you reply", () => {
        test.slow();

        /** Two voice messages from Bob, a text after them, and the room open. */
        async function setUp({
            page,
            app,
            bot,
        }: {
            page: Page;
            app: ElementAppPage;
            bot: Bot;
        }): Promise<{ first: Locator; second: Locator; text: Locator; firstId: string }> {
            const roomId = await app.client.createRoom({ name: "Voice" });
            await app.client.inviteUser(roomId, bot.credentials!.userId);
            await bot.joinRoom(roomId);
            await app.viewRoomById(roomId);
            const firstId = await sendVoiceMessage(bot, roomId, 30);
            const secondId = await sendVoiceMessage(bot, roomId, 30);
            const { event_id: textId } = await bot.sendMessage(roomId, "test");

            // The room's own timeline, not a thread's
            const timeline = page.getByTestId("timeline");
            const first = timeline.locator(`.mx_EventTile[data-event-id="${firstId}"]`);
            const second = timeline.locator(`.mx_EventTile[data-event-id="${secondId}"]`);
            const text = timeline.locator(`.mx_EventTile[data-event-id="${textId}"]`);
            await expect(first.getByRole("button", { name: "Play", exact: true })).toBeEnabled();
            await expect(second.getByRole("button", { name: "Play", exact: true })).toBeEnabled();
            await expect(text).toBeVisible();
            return { first, second, text, firstId };
        }

        /** Plays the message and waits until it got past its start. */
        async function startPlaying(message: Locator): Promise<void> {
            // A click while the timeline still lays out the last message can miss the button
            await expect(async () => {
                const play = message.getByRole("button", { name: "Play", exact: true });
                if (await play.isVisible()) await play.click();
                await expect(message.getByRole("button", { name: "Pause", exact: true })).toBeVisible({
                    timeout: 1000,
                });
            }).toPass();
            await expect.poll(() => seekBarValue(message)).toBeGreaterThan(0.02);
        }

        /** The first message plays on from where it was, and the second one waits at its start. */
        async function expectFirstPlaysOn(first: Locator, second: Locator, since: number): Promise<void> {
            await expect(first.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
            await expect.poll(() => seekBarValue(first)).toBeGreaterThan(since);
            await expect(second.getByRole("button", { name: "Play", exact: true })).toBeVisible();
            expect(await seekBarValue(second)).toBe(0);
        }

        test("when you reply to a message, to the one playing and send the reply", async ({ page, app, bot }) => {
            const { first, second, text } = await setUp({ page, app, bot });
            await startPlaying(first);

            // Replying to another message leaves the one playing alone
            let since = await seekBarValue(first);
            await text.locator(".mx_EventTile_line").click({ button: "right" });
            await page.getByRole("menuitem", { name: "Reply", exact: true }).click();
            const preview = page.locator(".mx_ReplyPreview");
            await expect(preview).toContainText("test");
            await expectFirstPlaysOn(first, second, since);

            // So does quoting it: the quote is another view of it, playing on too
            await page.getByRole("button", { name: "Cancel reply" }).click();
            await expect(preview).not.toBeVisible();
            since = await seekBarValue(first);
            await first.locator(".mx_EventTile_line").click({ button: "right", position: { x: 4, y: 4 } });
            await page.getByRole("menuitem", { name: "Reply", exact: true }).click();
            await expect(preview.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
            await expectFirstPlaysOn(first, second, since);

            // And sending the reply, which quotes it in the timeline
            since = await seekBarValue(first);
            await page.getByRole("textbox", { name: "Write a message…" }).fill("Nice tune");
            await page.keyboard.press("Enter");
            const reply = page.getByTestId("timeline").locator(".mx_EventTile").filter({ hasText: "Nice tune" });
            await expect(
                reply.locator(".mx_ReplyChain").getByRole("button", { name: "Pause", exact: true }),
            ).toBeVisible();
            await expect(preview).not.toBeVisible();
            await expectFirstPlaysOn(first, second, since);

            // Only its end plays the next one, at the speed it plays at
            const pill = first.getByRole("button", { name: /^Playback speed/ });
            for (const speed of ["1.5×", "2×", "3×"]) {
                await pill.click();
                await expect(pill).toHaveText(speed);
            }
            await expect(second.getByRole("button", { name: "Pause", exact: true })).toBeVisible({ timeout: 20_000 });
            await expect(first.getByRole("button", { name: "Play", exact: true })).toBeVisible();
            await expect(second.getByRole("button", { name: "Playback speed: 3×" })).toBeVisible();
        });

        test("when you reply in a thread to a message or to the one playing", async ({ page, app, bot }) => {
            const { first, second, text } = await setUp({ page, app, bot });
            await startPlaying(first);

            let since = await seekBarValue(first);
            await text.locator(".mx_EventTile_line").click({ button: "right" });
            await page.getByRole("menuitem", { name: "Reply in thread" }).click();
            const thread = page.locator(".mx_ThreadView");
            await expect(thread.getByText("test")).toBeVisible();
            await expectFirstPlaysOn(first, second, since);

            // The thread of the one playing shows it playing on
            since = await seekBarValue(first);
            await first.locator(".mx_EventTile_line").click({ button: "right", position: { x: 4, y: 4 } });
            await page.getByRole("menuitem", { name: "Reply in thread" }).click();
            await expect(thread.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
            await expectFirstPlaysOn(first, second, since);
        });
    });
});
