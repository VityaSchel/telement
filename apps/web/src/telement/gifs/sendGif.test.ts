/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "vitest-canvas-mock";
import encrypt, { type IEncryptedFile } from "matrix-encrypt-attachment";
import { EventType, type IContent, type MatrixClient, Room } from "matrix-js-sdk/src/matrix";
import { createTestClient, mkEvent, mockPlatformPeg, unmockPlatformPeg } from "test-utils";

import ContentMessages from "../../ContentMessages";
import Modal from "../../Modal";
import dis from "../../dispatcher/dispatcher";
import { Action } from "../../dispatcher/actions";
import SettingsStore from "../../settings/SettingsStore";
import { TimelineRenderingType } from "../../contexts/RoomContext";
import { LOCAL_ROOM_ID_PREFIX, LocalRoom } from "../../models/LocalRoom";
import { type Media, mediaFromMxc } from "../../customisations/Media";
import { GifDownloadError } from "./downloadGifFile";
import type { GiphyGif } from "./parseGiphyResponse";
import { SAVED_GIFS_EVENT_TYPE, type SavedGif } from "./savedGifs";
import { sendGif, sendSavedGif } from "./sendGif";

vi.mock("matrix-encrypt-attachment", () => ({ default: { encryptAttachment: vi.fn() } }));

vi.mock("../../customisations/Media", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../customisations/Media")>()),
    mediaFromMxc: vi.fn(),
}));

// Blurhashes are made in a worker, which tests don't have
vi.mock("../../BlurhashEncoder", () => ({
    BlurhashEncoder: { instance: { getBlurhash: vi.fn().mockResolvedValue("blurhash") } },
}));

const ME = "@me:example.org";
const ALICE = "@alice:example.org";
const ROOM = "!chat:example.org";
const THREAD = "$thread";

const ORIGINAL = "https://media3.giphy.com/media/abc/giphy.gif?cid=1&ep=v1_gifs_search&rid=giphy.gif&ct=g";
const DOWNSIZED = "https://media3.giphy.com/media/abc/giphy-downsized.gif?cid=1&ep=v1_gifs_search&ct=g";

/** Large enough that Element sends a thumbnail, which the canvas mock makes 480 × 270 × 4 bytes large. */
const GIF_BYTES = 1_000_000;

const gif: GiphyGif = {
    id: "abc",
    title: "Happy Dance GIF by Foo",
    images: {
        original: { url: ORIGINAL, width: 480, height: 270, size: GIF_BYTES },
        downsized: { url: DOWNSIZED, width: 400, height: 225, size: 40_000 },
    },
    preview: { url: ORIGINAL, width: 480, height: 270 },
};

/** Element reads a picture's size from an image element, which loads at once here. */
function loadImagesAtOnce(): void {
    Object.defineProperty(window.Image.prototype, "src", {
        configurable: true,
        set(this: HTMLImageElement) {
            window.setTimeout(() => this.onload?.(new Event("load")));
        },
    });
    Object.defineProperty(window.Image.prototype, "width", { configurable: true, get: () => 480 });
    Object.defineProperty(window.Image.prototype, "height", { configurable: true, get: () => 270 });
    vi.stubGlobal("OffscreenCanvas", undefined);
}

describe("sendGif", () => {
    const fetchMock = vi.fn<typeof fetch>();
    let client: MatrixClient;
    let room: Room;

    const sentContent = (): IContent => vi.mocked(client.sendMessage).mock.calls[0][2];

    beforeEach(() => {
        loadImagesAtOnce();

        vi.stubGlobal("fetch", fetchMock);
        fetchMock.mockImplementation(
            async () => new Response(new Uint8Array(GIF_BYTES), { headers: { "Content-Type": "image/gif" } }),
        );

        client = createTestClient();
        vi.mocked(client.getSafeUserId).mockReturnValue(ME);
        vi.mocked(client.getMediaConfig).mockResolvedValue({});
        vi.mocked(client.uploadContent)
            .mockResolvedValueOnce({ content_uri: "mxc://example.org/thumbnail" })
            .mockResolvedValueOnce({ content_uri: "mxc://example.org/gif" });
        vi.mocked(client.sendMessage).mockResolvedValue({ event_id: "$sent" });
        room = new Room(ROOM, client, ME);

        window.mxContentMessages = new ContentMessages();
        vi.spyOn(dis, "dispatch");
        vi.spyOn(Modal, "createDialog");
    });

    afterEach(() => {
        fetchMock.mockReset();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("sends the copy that Desktop's media helper re-encoded when it is smaller", async () => {
        const compressMedia = vi.fn().mockResolvedValue({
            data: new Uint8Array(300_000),
            mimetype: "image/gif",
            width: 480,
            height: 270,
        });
        mockPlatformPeg({ compressMedia });

        await sendGif(room, gif);

        expect(compressMedia).toHaveBeenCalledWith("gif", expect.objectContaining({ size: GIF_BYTES }));
        expect(sentContent().info).toMatchObject({ mimetype: "image/gif", size: 300_000 });
        unmockPlatformPeg();
    });

    it("uploads the GIF without asking, and sends it as an animated picture whose text is GIF", async () => {
        const sent = await sendGif(room, gif);

        expect(fetchMock).toHaveBeenCalledWith(ORIGINAL, expect.objectContaining({ credentials: "omit" }));
        expect(client.sendMessage).toHaveBeenCalledWith(ROOM, null, {
            "msgtype": "m.image",
            "body": "GIF",
            "url": "mxc://example.org/gif",
            "info": {
                "mimetype": "image/gif",
                "size": GIF_BYTES,
                "w": 480,
                "h": 270,
                "thumbnail_url": "mxc://example.org/thumbnail",
                "thumbnail_info": expect.objectContaining({ w: 480, h: 270, mimetype: "image/png" }),
                "xyz.amorgan.blurhash": "blurhash",
                "is_animated": true,
                "org.matrix.msc4230.is_animated": true,
            },
            "m.mentions": {},
        });
        expect(sentContent()).not.toHaveProperty("filename");
        expect(sent).toBe(sentContent());
        expect(Modal.createDialog).not.toHaveBeenCalled();
        expect(dis.dispatch).toHaveBeenCalledWith({ action: "message_sent" });
        expect(dis.dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ action: "reply_to_event" }));
    });

    it("sends an encrypted copy into an encrypted room, with its thumbnail encrypted too", async () => {
        vi.mocked(client.getCrypto()!.isEncryptionEnabledInRoom).mockResolvedValue(true);
        vi.mocked(encrypt.encryptAttachment).mockImplementation(async () => ({
            data: new ArrayBuffer(16),
            info: { key: { k: "key" }, iv: "iv", hashes: { sha256: "hash" }, v: "v2" } as unknown as IEncryptedFile,
        }));

        await sendGif(room, gif);

        const content = sentContent();
        expect(content.file).toMatchObject({ url: "mxc://example.org/gif", key: { k: "key" } });
        expect(content.info.thumbnail_file).toMatchObject({ url: "mxc://example.org/thumbnail", key: { k: "key" } });
        expect(content.url).toBeUndefined();
        expect(content.info.thumbnail_url).toBeUndefined();
        expect(client.uploadContent).toHaveBeenCalledWith(
            expect.any(Blob),
            expect.objectContaining({ type: "application/octet-stream", includeFilename: false }),
        );
    });

    it("keeps the GIF sent first among the user's GIFs", async () => {
        await sendGif(room, gif);

        expect(client.setAccountData).toHaveBeenCalledWith(SAVED_GIFS_EVENT_TYPE, {
            gifs: [{ url: "mxc://example.org/gif", body: "GIF", info: sentContent().info }],
        });
    });

    it("keeps an unencrypted copy of a GIF sent into an encrypted room for the user's GIFs", async () => {
        vi.mocked(client.getCrypto()!.isEncryptionEnabledInRoom).mockResolvedValue(true);
        vi.mocked(encrypt.encryptAttachment).mockImplementation(async () => ({
            data: new ArrayBuffer(16),
            info: { key: { k: "key" }, iv: "iv", hashes: { sha256: "hash" }, v: "v2" } as unknown as IEncryptedFile,
        }));
        vi.mocked(client.uploadContent).mockResolvedValueOnce({ content_uri: "mxc://example.org/copy" });

        await sendGif(room, gif);

        expect(client.uploadContent).toHaveBeenLastCalledWith(expect.any(File), {
            type: "image/gif",
            includeFilename: false,
        });
        const [, list] = vi.mocked(client.setAccountData).mock.lastCall!;
        expect(list).toEqual({
            gifs: [
                {
                    url: "mxc://example.org/copy",
                    body: "GIF",
                    info: expect.not.objectContaining({ thumbnail_file: expect.anything() }),
                },
            ],
        });
    });

    it("replies to a message, mentioning its sender, and clears the reply in the composer it was picked in", async () => {
        const replyTo = mkEvent({
            event: true,
            type: EventType.RoomMessage,
            room: ROOM,
            user: ALICE,
            id: "$message",
            content: { msgtype: "m.text", body: "Hi" },
        });

        await sendGif(room, gif, { replyTo });

        expect(sentContent()).toMatchObject({
            "m.relates_to": { "m.in_reply_to": { event_id: "$message" } },
            "m.mentions": { user_ids: [ALICE] },
        });
        expect(dis.dispatch).toHaveBeenCalledWith({
            action: "reply_to_event",
            event: null,
            context: TimelineRenderingType.Room,
        });
    });

    it("sends in a thread as its composer would, so that the thread's upload bar shows it", async () => {
        await sendGif(room, gif, { threadId: THREAD });

        const relation = {
            "rel_type": "m.thread",
            "event_id": THREAD,
            "is_falling_back": true,
            "m.in_reply_to": { event_id: THREAD },
        };
        expect(client.sendMessage).toHaveBeenCalledWith(
            ROOM,
            THREAD,
            expect.objectContaining({ "m.relates_to": relation }),
        );
        expect(dis.dispatch).toHaveBeenCalledWith(
            expect.objectContaining({ action: Action.UploadStarted, upload: expect.objectContaining({ relation }) }),
        );
    });

    it("replies in a thread, clearing the reply in the thread's composer", async () => {
        const replyTo = mkEvent({
            event: true,
            type: EventType.RoomMessage,
            room: ROOM,
            user: ALICE,
            id: "$reply",
            content: { "msgtype": "m.text", "body": "Hi", "m.relates_to": { rel_type: "m.thread", event_id: THREAD } },
        });

        await sendGif(room, gif, { threadId: THREAD, replyTo });

        expect(sentContent()["m.relates_to"]).toEqual({
            "rel_type": "m.thread",
            "event_id": THREAD,
            "is_falling_back": false,
            "m.in_reply_to": { event_id: "$reply" },
        });
        expect(dis.dispatch).toHaveBeenCalledWith({
            action: "reply_to_event",
            event: null,
            context: TimelineRenderingType.Thread,
        });
    });

    it("sends to a local room once it exists", async () => {
        const localRoom = new LocalRoom(`${LOCAL_ROOM_ID_PREFIX}chat`, client, ME);
        vi.mocked(client.getRoom).mockImplementation((roomId) => (roomId === localRoom.roomId ? localRoom : null));

        const sent = sendGif(localRoom, gif);
        await vi.waitFor(() =>
            expect(dis.dispatch).toHaveBeenCalledWith({ action: "local_room_event", roomId: localRoom.roomId }),
        );
        expect(client.sendMessage).not.toHaveBeenCalled();

        localRoom.afterCreateCallbacks.forEach((callback) => callback("!created:example.org"));
        await sent;
        expect(client.sendMessage).toHaveBeenCalledWith(
            "!created:example.org",
            null,
            expect.objectContaining({ body: "GIF" }),
        );
    });

    it("sends a smaller copy when the original is larger than the server accepts", async () => {
        vi.mocked(client.getMediaConfig).mockResolvedValue({ "m.upload.size": 50_000 });
        fetchMock.mockImplementation(
            async () => new Response(new Uint8Array(40_000), { headers: { "Content-Type": "image/gif" } }),
        );

        await sendGif(room, gif);

        expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([DOWNSIZED]);
        expect(sentContent().info.size).toBe(40_000);
    });

    it("says Preparing GIF… in the upload bar while the GIF downloads, then shows its upload there", async () => {
        const download = Promise.withResolvers<Response>();
        fetchMock.mockReturnValue(download.promise);
        const uploaded = Promise.withResolvers<{ content_uri: string }>();
        vi.mocked(client.uploadContent)
            .mockReset()
            .mockResolvedValueOnce({ content_uri: "mxc://example.org/thumbnail" })
            .mockReturnValueOnce(uploaded.promise);
        const contentMessages = ContentMessages.sharedInstance();

        const sent = sendGif(room, gif);
        await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
        const [upload] = contentMessages.getCurrentUploads();
        expect(upload).toMatchObject({ roomId: ROOM, fileName: "GIF", preparingLabel: "Preparing GIF…" });

        download.resolve(new Response(new Uint8Array(GIF_BYTES), { headers: { "Content-Type": "image/gif" } }));
        await vi.waitFor(() => expect(client.uploadContent).toHaveBeenCalledTimes(2));
        expect(upload.preparingLabel).toBeUndefined();
        expect(contentMessages.getCurrentUploads()).toEqual([upload]);
        expect(upload.total).toBe(GIF_BYTES);
        uploaded.resolve({ content_uri: "mxc://example.org/gif" });
        await sent;
        expect(contentMessages.getCurrentUploads()).toEqual([]);
        expect(client.sendMessage).toHaveBeenCalledTimes(1);
    });

    it("stops the download when the upload bar's cancel button is clicked, sending nothing", async () => {
        fetchMock.mockImplementation(
            (_url, init) =>
                new Promise((_resolve, reject) =>
                    init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)),
                ),
        );
        const contentMessages = ContentMessages.sharedInstance();

        const sent = sendGif(room, gif);
        await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
        contentMessages.cancelUpload(contentMessages.getCurrentUploads()[0]);

        await expect(sent).resolves.toBeUndefined();
        expect(client.uploadContent).not.toHaveBeenCalled();
        expect(client.sendMessage).not.toHaveBeenCalled();
    });

    it("sends nothing when the GIF can't be downloaded, and leaves the upload bar", async () => {
        fetchMock.mockImplementation(
            async () => new Response("<html></html>", { headers: { "Content-Type": "text/html" } }),
        );

        await expect(sendGif(room, gif)).rejects.toBeInstanceOf(GifDownloadError);
        expect(client.uploadContent).not.toHaveBeenCalled();
        expect(client.sendMessage).not.toHaveBeenCalled();
        expect(ContentMessages.sharedInstance().getCurrentUploads()).toEqual([]);
    });

    it("leaves Element's dialog to say that the upload failed", async () => {
        vi.mocked(client.uploadContent).mockReset().mockRejectedValue(new Error("Network error"));
        vi.mocked(Modal.createDialog).mockReturnValue({} as ReturnType<typeof Modal.createDialog>);

        await expect(sendGif(room, gif)).resolves.toBeUndefined();
        expect(Modal.createDialog).toHaveBeenCalledTimes(1);
        expect(client.sendMessage).not.toHaveBeenCalled();
    });

    it("asks a guest to register instead", async () => {
        vi.mocked(client.isGuest).mockReturnValue(true);

        await expect(sendGif(room, gif)).resolves.toBeUndefined();
        expect(dis.dispatch).toHaveBeenCalledWith({ action: "require_registration" });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("scrolls to the bottom when the user asked for that after sending", async () => {
        vi.spyOn(SettingsStore, "getValue").mockImplementation((name) => name === "scrollToBottomOnMessageSent");

        await sendGif(room, gif, { threadId: THREAD });

        expect(dis.dispatch).toHaveBeenCalledWith({
            action: "scroll_to_bottom",
            timelineRenderingType: TimelineRenderingType.Thread,
        });
    });
});

describe("sendSavedGif", () => {
    const saved: SavedGif = {
        url: "mxc://example.org/saved",
        body: "GIF",
        info: { mimetype: "image/gif", size: 9, w: 480, h: 270 },
    };
    let client: MatrixClient;
    let room: Room;

    beforeEach(() => {
        loadImagesAtOnce();
        client = createTestClient();
        vi.mocked(client.getSafeUserId).mockReturnValue(ME);
        vi.mocked(client.getMediaConfig).mockResolvedValue({});
        vi.mocked(client.sendMessage).mockResolvedValue({ event_id: "$sent" });
        room = new Room(ROOM, client, ME);
        window.mxContentMessages = new ContentMessages();
        vi.spyOn(dis, "dispatch");
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("sends the copy itself into an unencrypted room, as a reply, and puts it first among the user's GIFs", async () => {
        const replyTo = mkEvent({
            event: true,
            type: EventType.RoomMessage,
            room: ROOM,
            user: ALICE,
            id: "$message",
            content: { msgtype: "m.text", body: "Hi" },
        });

        await sendSavedGif(room, saved, { replyTo });

        expect(client.uploadContent).not.toHaveBeenCalled();
        expect(client.sendMessage).toHaveBeenCalledWith(ROOM, null, {
            "msgtype": "m.image",
            "body": "GIF",
            "url": "mxc://example.org/saved",
            "info": { ...saved.info, "is_animated": true, "org.matrix.msc4230.is_animated": true },
            "m.relates_to": { "m.in_reply_to": { event_id: "$message" } },
            "m.mentions": { user_ids: [ALICE] },
        });
        expect(dis.dispatch).toHaveBeenCalledWith({ action: "reply_to_event", event: null, context: "Room" });
        expect(dis.dispatch).toHaveBeenCalledWith({ action: "message_sent" });
        expect(client.setAccountData).toHaveBeenCalledWith(SAVED_GIFS_EVENT_TYPE, { gifs: [saved] });
    });

    it("sends in a thread as its composer would", async () => {
        await sendSavedGif(room, saved, { threadId: THREAD });

        expect(client.sendMessage).toHaveBeenCalledWith(
            ROOM,
            THREAD,
            expect.objectContaining({
                "m.relates_to": {
                    "rel_type": "m.thread",
                    "event_id": THREAD,
                    "is_falling_back": true,
                    "m.in_reply_to": { event_id: THREAD },
                },
            }),
        );
    });

    it("uploads a copy encrypted for an encrypted room, saying Preparing GIF… while it downloads", async () => {
        vi.mocked(client.getCrypto()!.isEncryptionEnabledInRoom).mockResolvedValue(true);
        vi.mocked(encrypt.encryptAttachment).mockImplementation(async () => ({
            data: new ArrayBuffer(16),
            info: { key: { k: "key" }, iv: "iv", hashes: { sha256: "hash" }, v: "v2" } as unknown as IEncryptedFile,
        }));
        vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://example.org/encrypted" });
        const download = Promise.withResolvers<Response>();
        vi.mocked(mediaFromMxc).mockReturnValue({ downloadSource: () => download.promise } as unknown as Media);

        const sent = sendSavedGif(room, saved);
        await vi.waitFor(() =>
            expect(ContentMessages.sharedInstance().getCurrentUploads()).toEqual([
                expect.objectContaining({ preparingLabel: "Preparing GIF…" }),
            ]),
        );
        expect(mediaFromMxc).toHaveBeenCalledWith(saved.url, client);
        download.resolve(new Response(new Uint8Array(GIF_BYTES), { headers: { "Content-Type": "image/gif" } }));
        await sent;

        const content = vi.mocked(client.sendMessage).mock.calls[0][2] as IContent;
        expect(content).toMatchObject({ body: "GIF", file: { url: "mxc://example.org/encrypted" } });
        expect(content.url).toBeUndefined();
        expect(client.setAccountData).toHaveBeenCalledWith(SAVED_GIFS_EVENT_TYPE, { gifs: [saved] });
    });

    it("leaves a message that couldn't be sent to the timeline, which offers to try again", async () => {
        vi.mocked(client.sendMessage).mockRejectedValue(new Error("Network error"));

        await expect(sendSavedGif(room, saved)).resolves.toBeUndefined();
        expect(client.setAccountData).not.toHaveBeenCalled();
    });
});
