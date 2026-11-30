/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventType, type MatrixClient, MatrixEvent, MsgType } from "matrix-js-sdk/src/matrix";
import type { MediaEventContent } from "matrix-js-sdk/src/types";

import { MediaEventHelper } from "../../utils/MediaEventHelper";
import { findSavedGifOfMessage, isGifMessage, keepSentGif, saveGifFromMessage } from "./gifLibrary";
import { getSavedGifs, SAVED_GIFS_EVENT_TYPE, type SavedGif } from "./savedGifs";

vi.mock("../../utils/MediaEventHelper", () => ({
    MediaEventHelper: vi.fn(
        class {
            public sourceBlob = { value: Promise.resolve(new Blob(["decrypted"], { type: "image/gif" })) };
            public destroy = vi.fn();
        },
    ),
}));

const INFO = { mimetype: "image/gif", size: 9, w: 480, h: 270 };
const ENCRYPTED_FILE = {
    url: "mxc://example.org/ciphertext",
    key: { k: "key" },
    iv: "iv",
    hashes: { sha256: "hash" },
    v: "v2",
} as unknown as MediaEventContent["file"];

function message(content: object, type: string = EventType.RoomMessage): MatrixEvent {
    return new MatrixEvent({ type, content, room_id: "!chat:example.org", sender: "@ana:example.org" });
}

describe("the user's GIF copies", () => {
    let accountData: Map<string, MatrixEvent>;
    let client: MatrixClient;

    beforeEach(() => {
        accountData = new Map();
        client = {
            getAccountData: (type: string) => accountData.get(type),
            setAccountData: vi.fn(async (type: string, content: object) => {
                accountData.set(type, new MatrixEvent({ type, content }));
                return {};
            }),
            uploadContent: vi.fn(async () => ({ content_uri: "mxc://example.org/copy" })),
        } as unknown as MatrixClient;
    });

    describe("isGifMessage", () => {
        it("takes a picture that moves, as its flags say, else a GIF file", () => {
            const image = (info: object) => message({ msgtype: "m.image", body: "GIF", url: "mxc://x/y", info });

            expect(isGifMessage(image({ "mimetype": "image/webp", "org.matrix.msc4230.is_animated": true }))).toBe(
                true,
            );
            expect(isGifMessage(image({ mimetype: "image/png", is_animated: true }))).toBe(true);
            expect(isGifMessage(image({ mimetype: "image/gif" }))).toBe(true);
            expect(isGifMessage(image({ "mimetype": "image/gif", "org.matrix.msc4230.is_animated": false }))).toBe(
                false,
            );
            expect(isGifMessage(image({ mimetype: "image/jpeg" }))).toBe(false);
            expect(isGifMessage(message({ msgtype: "m.image", body: "GIF", file: ENCRYPTED_FILE, info: INFO }))).toBe(
                true,
            );
        });

        it("leaves out other messages, stickers and pictures without a file", () => {
            expect(isGifMessage(message({ msgtype: "m.video", url: "mxc://x/y", info: INFO }))).toBe(false);
            expect(isGifMessage(message({ url: "mxc://x/y", body: "🦊", info: INFO }, EventType.Sticker))).toBe(false);
            expect(isGifMessage(message({ msgtype: "m.image", body: "GIF", info: INFO }))).toBe(false);
        });
    });

    describe("saveGifFromMessage", () => {
        it("keeps an unencrypted GIF as it is, with its thumbnail", async () => {
            const info = { ...INFO, thumbnail_url: "mxc://example.org/still", thumbnail_info: { w: 480, h: 270 } };

            await saveGifFromMessage(client, message({ msgtype: "m.image", body: "GIF", url: "mxc://x/gif", info }));

            expect(getSavedGifs(client)).toEqual([{ url: "mxc://x/gif", body: "GIF", info }]);
            expect(client.uploadContent).not.toHaveBeenCalled();
        });

        it("uploads an unencrypted copy of an encrypted GIF, without its encrypted thumbnail", async () => {
            const event = message({
                msgtype: "m.image",
                body: "GIF",
                file: ENCRYPTED_FILE,
                info: { ...INFO, thumbnail_file: ENCRYPTED_FILE, thumbnail_info: { w: 480, h: 270 } },
            });

            await saveGifFromMessage(client, event);

            expect(MediaEventHelper).toHaveBeenCalledWith(event);
            const [blob, options] = vi.mocked(client.uploadContent).mock.calls[0];
            expect(await (blob as Blob).text()).toBe("decrypted");
            expect(options).toEqual({ type: "image/gif", includeFilename: false });
            expect(getSavedGifs(client)).toEqual([{ url: "mxc://example.org/copy", body: "GIF", info: INFO }]);
            expect(findSavedGifOfMessage(client, event)?.url).toBe("mxc://example.org/copy");
        });
    });

    describe("keepSentGif", () => {
        const file = new File(["gif"], "GIF", { type: "image/gif" });

        it("keeps a GIF sent unencrypted as it was uploaded", async () => {
            await keepSentGif(client, { msgtype: MsgType.Image, body: "GIF", url: "mxc://x/sent", info: INFO }, file);

            expect(getSavedGifs(client)).toEqual([{ url: "mxc://x/sent", body: "GIF", info: INFO }]);
        });

        it("uploads an unencrypted copy of a GIF sent encrypted, once", async () => {
            const content: MediaEventContent = {
                msgtype: MsgType.Image,
                body: "GIF",
                file: ENCRYPTED_FILE,
                info: INFO,
            };
            const older: SavedGif = { url: "mxc://x/older", body: "GIF", info: { ...INFO, size: 1 } };
            accountData.set(
                SAVED_GIFS_EVENT_TYPE,
                new MatrixEvent({ type: SAVED_GIFS_EVENT_TYPE, content: { gifs: [older] } }),
            );

            await keepSentGif(client, content, file);
            expect(client.uploadContent).toHaveBeenCalledWith(file, { type: "image/gif", includeFilename: false });
            await keepSentGif(client, content, file);

            expect(client.uploadContent).toHaveBeenCalledTimes(1);
            expect(getSavedGifs(client).map(({ url }) => url)).toEqual(["mxc://example.org/copy", "mxc://x/older"]);
        });
    });
});
