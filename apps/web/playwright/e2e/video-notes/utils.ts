/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type Locator, type Page } from "@playwright/test";

import type { Client } from "../../pages/client";
import { readSampleFile, readSampleFileSync } from "../../sample-files";

/** Presses the record button and keeps it down, where the pointer is still on the page when this returns. */
export async function pressRecordButton(page: Page, button: Locator): Promise<{ x: number; y: number }> {
    const box = (await button.boundingBox())!;
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(centre.x, centre.y);
    await page.mouse.down();
    return centre;
}

/** Sends a round video note of 5secvid.webm. */
export async function sendVideoNote(client: Client, roomId: string): Promise<void> {
    const file = await readSampleFile("5secvid.webm", null);
    const upload = await client.uploadContent(file, { name: "Video message.webm", type: "video/webm" });
    await client.sendEvent(roomId, null, "m.room.message", {
        "msgtype": "m.video",
        "body": "Video message.webm",
        "url": upload.content_uri,
        "info": { mimetype: "video/webm", w: 512, h: 512, duration: 5000, size: file.byteLength },
        "org.interferolog.circle": true,
    });
}

/**
 * Sends a round video note whose video is the picture riot.png, which doesn't play, so its first frame stays.
 * @returns the note's event ID and the picture's MXC URL.
 */
export async function sendPictureVideoNote(
    client: Client,
    roomId: string,
): Promise<{ eventId: string; picture: string }> {
    const { content_uri: picture } = await client.uploadContent(readSampleFileSync("riot.png", null), {
        type: "image/png",
    });
    const { event_id: eventId } = await client.sendMessage(roomId, {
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
    return { eventId, picture };
}
