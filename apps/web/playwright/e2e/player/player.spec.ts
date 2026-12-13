/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type Locator, type Page } from "@playwright/test";

import { test, expect } from "../../element-web-test";
import type { Client } from "../../pages/client";
import { readSampleFile } from "../../sample-files";

test.use({ displayName: "Alice", botCreateOpts: { displayName: "Leo" } });

/** A tone, sent as the composer sends a voice message. */
async function sendVoiceMessage(client: Client, roomId: string, seconds: 8 | 30): Promise<string> {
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

function getPlayer(page: Page): Locator {
    return page.getByRole("region", { name: "Player" });
}

/** How far the player's message has played, from 0 to 1000. */
function position(player: Locator): Promise<number> {
    return player
        .getByRole("slider", { name: "Position" })
        .evaluate((slider: HTMLInputElement) => Number(slider.value));
}

test.describe("Player", () => {
    test(
        "plays a voice message on in other chats and screens, then the next one past text, and closes",
        { tag: "@screenshot" },
        async ({ page, app, bot }) => {
            const roomId = await app.client.createRoom({ name: "Hike" });
            await app.client.inviteUser(roomId, bot.credentials!.userId);
            await bot.joinRoom(roomId);
            await app.client.createRoom({ name: "Garden" });
            const firstId = await sendVoiceMessage(bot, roomId, 30);
            await bot.sendMessage(roomId, "On my way");
            await sendVoiceMessage(bot, roomId, 8);
            await app.viewRoomById(roomId);

            const first = page.getByTestId("timeline").locator(`.mx_EventTile[data-event-id="${firstId}"]`);
            const player = getPlayer(page);
            await expect(player).toHaveCount(0);
            await expect(async () => {
                await first.getByRole("button", { name: "Play", exact: true }).click();
                await expect(player).toBeVisible({ timeout: 1000 });
            }).toPass();

            // Under the header, with who sent it and what it is
            await expect(player).toContainText("LeoVoice message");
            await expect(player.getByRole("button", { name: "Pause" })).toBeVisible();
            await expect(player.getByRole("button", { name: "Previous message" })).toBeDisabled();
            await expect(player.getByRole("button", { name: "Next message" })).toBeEnabled();

            // It plays on in another chat, under that chat's header, and on the home screen
            await app.viewRoomByName("Garden");
            await expect(page.getByRole("main").getByRole("heading", { name: "Garden" })).toBeVisible();
            await expect(player.getByRole("button", { name: "Pause" })).toBeVisible();
            const inGarden = await position(player);
            await expect.poll(() => position(player)).toBeGreaterThan(inGarden);
            await page.goto("/#/home");
            await expect(player.getByRole("button", { name: "Pause" })).toBeVisible();

            // Paused halfway, as the pane looks in a chat
            await app.viewRoomByName("Garden");
            await player.getByRole("button", { name: "Pause" }).click();
            await player.getByRole("slider", { name: "Position" }).fill("500");
            await expect(player).toContainText("0:15");
            await page.mouse.move(0, 0);
            await page.locator("body").focus();
            await expect(player).toMatchScreenshot("player-pane.png");

            // The next voice message, past the text, and the message itself shows in its chat
            await player.getByRole("button", { name: "Next message" }).click();
            await expect(player.getByRole("button", { name: "Pause" })).toBeVisible();
            await expect(player.getByRole("button", { name: "Next message" })).toBeDisabled();
            await expect(player.getByRole("button", { name: "Previous message" })).toBeEnabled();
            await player.getByRole("button", { name: /^Leo/ }).click();
            await expect(page.getByRole("main").getByRole("heading", { name: "Hike" })).toBeVisible();

            // It was the newest, so the player closes at its end
            await expect(player).toHaveCount(0, { timeout: 15_000 });
        },
    );

    test("changes the speed from its menu and closes", async ({ page, app, bot }) => {
        const roomId = await app.client.createRoom({ name: "Hike" });
        await app.client.inviteUser(roomId, bot.credentials!.userId);
        await bot.joinRoom(roomId);
        const firstId = await sendVoiceMessage(bot, roomId, 30);
        await app.viewRoomById(roomId);
        const first = page.getByTestId("timeline").locator(`.mx_EventTile[data-event-id="${firstId}"]`);
        const player = getPlayer(page);
        await expect(async () => {
            await first.getByRole("button", { name: "Play", exact: true }).click();
            await expect(player).toBeVisible({ timeout: 1000 });
        }).toPass();

        await player.getByRole("button", { name: "Playback speed: 1x" }).click();
        const slider = page.getByRole("dialog", { name: "Playback speed" }).getByRole("slider");
        await expect(slider).toBeFocused();
        for (let step = 0; step < 5; step++) await page.keyboard.press("ArrowRight");
        await expect(player.getByRole("button", { name: "Playback speed: 1.5x" })).toBeVisible();
        await page.getByRole("button", { name: "Set to default" }).click();
        await expect(player.getByRole("button", { name: "Playback speed: 1x" })).toBeVisible();

        await player.getByRole("button", { name: "Close player" }).click();
        await expect(player).toHaveCount(0);
        await expect(first.getByRole("button", { name: "Play", exact: true })).toBeVisible();
    });

    test("plays a round video message on in another chat, floating, and back in its place", async ({
        page,
        app,
        user,
    }) => {
        expect(user.userId).toBeTruthy();
        const roomId = await app.client.createRoom({ name: "Hike" });
        await app.client.createRoom({ name: "Garden" });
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
        const timeline = page.getByTestId("timeline");
        await timeline.getByRole("button", { name: "Play video message" }).click();

        const player = getPlayer(page);
        await expect(player).toContainText("AliceVideo message");
        // The videos playing with sound: where each is, and how far it has played
        const playing = (): Promise<{ inTimeline: boolean; time: number }[]> =>
            page.evaluate(() =>
                [...document.querySelectorAll("video")]
                    .filter((video) => !video.muted && !video.paused)
                    .map((video) => ({
                        inTimeline: !!video.closest("[data-testid='timeline']"),
                        time: video.currentTime,
                    })),
            );
        await expect.poll(async () => (await playing()).map(({ inTimeline }) => inTimeline)).toEqual([true]);
        await expect.poll(async () => (await playing())[0]?.time ?? 0).toBeGreaterThan(0.3);

        // In another chat it plays on, floating in a corner, as the pane shows
        await app.viewRoomByName("Garden");
        await expect(page.getByRole("main").getByRole("heading", { name: "Garden" })).toBeVisible();
        await expect.poll(async () => (await playing()).map(({ inTimeline }) => inTimeline)).toEqual([false]);
        const inGarden = (await playing())[0].time;
        await expect.poll(async () => (await playing())[0]?.time ?? 0).toBeGreaterThan(inGarden);
        await expect(player.getByRole("button", { name: "Pause" })).toBeVisible();

        // Back in its chat, it plays on in its message, from where it got to
        await app.viewRoomById(roomId);
        await expect.poll(async () => (await playing()).map(({ inTimeline }) => inTimeline)).toEqual([true]);
        expect((await playing())[0].time).toBeGreaterThan(inGarden);

        await player.getByRole("button", { name: "Close player" }).click();
        await expect(player).toHaveCount(0);
        await expect(page.getByTestId("timeline").getByRole("button", { name: "Play video message" })).toBeVisible();
    });
});
