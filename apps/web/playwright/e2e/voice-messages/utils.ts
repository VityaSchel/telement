/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { Client } from "../../pages/client";
import { readSampleFile } from "../../sample-files";

/**
 * A tone, sent as the composer sends a voice message: 8 seconds long, or 30 for tests that do more while it plays.
 * @returns the message's event ID.
 */
export async function sendVoiceMessage(client: Client, roomId: string, seconds: 8 | 30 = 8): Promise<string> {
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
