/*
Copyright 2026 Element Creations Ltd.
Copyright 2024 New Vector Ltd.
Copyright 2022 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import "vitest-canvas-mock";
import {
    type ISendEventResponse,
    type MatrixClient,
    MatrixError,
    RelationType,
    type UploadResponse,
} from "matrix-js-sdk/src/matrix";
import { type ImageInfo } from "matrix-js-sdk/src/types";
import encrypt, { type IEncryptedFile } from "matrix-encrypt-attachment";
import { createTestClient, flushPromises, mkEvent } from "test-utils";

import ContentMessages, { UploadCanceledError, uploadFile } from "./ContentMessages";
import { clearUploadedMediaCache, queryUploadedMediaCache } from "./utils/UploadedMediaCache";
import { doMaybeLocalRoomAction } from "./utils/local-room";
import { BlurhashEncoder } from "./BlurhashEncoder";
import Modal from "./Modal";
import ErrorDialog from "./components/views/dialogs/ErrorDialog";
import { _t } from "./languageHandler";
import dis from "./dispatcher/dispatcher";
import { Action } from "./dispatcher/actions";
import UploadConfirmDialog from "./components/views/dialogs/UploadConfirmDialog";
import SettingsStore from "./settings/SettingsStore";
import { SettingLevel } from "./settings/SettingLevel";
import { stripFileMetadata } from "./utils/media/stripFileMetadata";
import { MetadataStripError } from "./utils/media/MetadataStripError";
import { compressForSending } from "./telement/media/compressForSending";

vi.mock("matrix-encrypt-attachment", () => ({ default: { encryptAttachment: vi.fn().mockResolvedValue({}) } }));

vi.mock("./BlurhashEncoder", () => ({
    BlurhashEncoder: {
        instance: {
            getBlurhash: vi.fn(),
        },
    },
}));

vi.mock("./utils/local-room", () => ({
    doMaybeLocalRoomAction: vi.fn(),
}));

vi.mock("./telement/media/compressForSending", () => ({
    compressForSending: vi.fn(async (file: File) => file),
}));

vi.mock("./utils/media/stripFileMetadata", async (importOriginal) => ({
    ...(await importOriginal()),
    // Most tests send placeholder files which are not valid media, so pass them through unchanged.
    stripFileMetadata: vi.fn(async (file: File) => file),
}));

const createElement = document.createElement.bind(document);

vi.stubGlobal("OffscreenCanvas", undefined);

describe("ContentMessages", () => {
    const stickerUrl = "https://example.com/sticker";
    const roomId = "!room:example.com";
    const imageInfo = {} as unknown as ImageInfo;
    const text = "test sticker";
    let client: MatrixClient;
    let contentMessages: ContentMessages;
    let prom: Promise<ISendEventResponse>;

    beforeEach(() => {
        client = createTestClient();
        contentMessages = new ContentMessages();
        prom = Promise.resolve<ISendEventResponse>({ event_id: "$event_id" });
    });

    describe("sendStickerContentToRoom", () => {
        beforeEach(() => {
            vi.mocked(client.sendStickerMessage).mockReturnValue(prom);
            vi.mocked(doMaybeLocalRoomAction).mockImplementation(
                <T>(roomId: string, fn: (actualRoomId: string) => Promise<T>, client?: MatrixClient) => {
                    return fn(roomId);
                },
            );
        });

        it("should forward the call to doMaybeLocalRoomAction", async () => {
            await contentMessages.sendStickerContentToRoom(stickerUrl, roomId, null, imageInfo, text, client);
            expect(client.sendStickerMessage).toHaveBeenCalledWith(roomId, null, stickerUrl, imageInfo, text);
        });
    });

    describe("sendContentToRoom", () => {
        const roomId = "!roomId:server";
        beforeEach(() => {
            Object.defineProperty(global.Image.prototype, "src", {
                // Define the property setter
                configurable: true,
                set(src) {
                    window.setTimeout(() => this.onload());
                },
            });
            Object.defineProperty(global.Image.prototype, "height", {
                configurable: true,
                get() {
                    return 600;
                },
            });
            Object.defineProperty(global.Image.prototype, "width", {
                configurable: true,
                get() {
                    return 800;
                },
            });
            vi.mocked(doMaybeLocalRoomAction).mockImplementation(
                <T>(roomId: string, fn: (actualRoomId: string) => Promise<T>) => fn(roomId),
            );
            vi.mocked(BlurhashEncoder.instance.getBlurhash).mockResolvedValue("blurhashstring");
        });

        it("should use m.image for image files", async () => {
            vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/file" });
            const file = new File([], "fileName", { type: "image/jpeg" });
            await contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined);
            expect(client.sendMessage).toHaveBeenCalledWith(
                roomId,
                null,
                expect.objectContaining({
                    url: "mxc://server/file",
                    msgtype: "m.image",
                }),
            );
        });

        it("should use m.image for PNG files which cannot be parsed but successfully thumbnail", async () => {
            vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/file" });
            const file = new File([], "fileName", { type: "image/png" });
            await contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined);
            expect(client.sendMessage).toHaveBeenCalledWith(
                roomId,
                null,
                expect.objectContaining({
                    url: "mxc://server/file",
                    msgtype: "m.image",
                }),
            );
        });

        it("should fall back to m.file for invalid image files", async () => {
            vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/file" });
            const file = new File([], "fileName", { type: "image/jpeg" });
            vi.mocked(BlurhashEncoder.instance.getBlurhash).mockRejectedValue("NOT_AN_IMAGE");
            await contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined);
            expect(client.sendMessage).toHaveBeenCalledWith(
                roomId,
                null,
                expect.objectContaining({
                    url: "mxc://server/file",
                    msgtype: "m.file",
                }),
            );
        });

        it("should use m.video for video files", async () => {
            vi.spyOn(document, "createElement").mockImplementation((tagName) => {
                const element = createElement(tagName);
                if (tagName === "video") {
                    (<HTMLVideoElement>element).load = vi.fn();
                    (<HTMLVideoElement>element).play = () => element.onloadeddata!(new Event("loadeddata"));
                    (<HTMLVideoElement>element).pause = vi.fn();
                    Object.defineProperty(element, "videoHeight", {
                        get() {
                            return 600;
                        },
                    });
                    Object.defineProperty(element, "videoWidth", {
                        get() {
                            return 800;
                        },
                    });
                    Object.defineProperty(element, "duration", {
                        get() {
                            return 123;
                        },
                    });
                }
                return element;
            });

            vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/file" });
            const file = new File([], "fileName", { type: "video/mp4" });
            await contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined);
            expect(client.sendMessage).toHaveBeenCalledWith(
                roomId,
                null,
                expect.objectContaining({
                    url: "mxc://server/file",
                    msgtype: "m.video",
                    info: expect.objectContaining({
                        duration: 123000,
                    }),
                }),
            );
        });

        it("should use m.audio for audio files", async () => {
            vi.spyOn(document, "createElement").mockImplementation((tagName) => {
                const element = createElement(tagName);
                if (tagName === "audio") {
                    Object.defineProperty(element, "duration", {
                        get() {
                            return 621;
                        },
                    });
                    Object.defineProperty(element, "src", {
                        set() {
                            element.onloadedmetadata!(new Event("loadedmetadata"));
                        },
                    });
                }
                return element;
            });

            vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/file" });
            const file = new File([], "fileName", { type: "audio/mp3" });
            await contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined);
            expect(client.sendMessage).toHaveBeenCalledWith(
                roomId,
                null,
                expect.objectContaining({
                    url: "mxc://server/file",
                    msgtype: "m.audio",
                    info: expect.objectContaining({
                        duration: 621000,
                    }),
                }),
            );
        });

        it("should fall back to m.file for invalid audio files", async () => {
            vi.spyOn(document, "createElement").mockImplementation((tagName) => {
                const element = createElement(tagName);
                if (tagName === "audio") {
                    Object.defineProperty(element, "src", {
                        set() {
                            element.onerror!("fail");
                        },
                    });
                }
                return element;
            });
            vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/file" });
            const file = new File([], "fileName", { type: "audio/mp3" });
            await contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined);
            expect(client.sendMessage).toHaveBeenCalledWith(
                roomId,
                null,
                expect.objectContaining({
                    url: "mxc://server/file",
                    msgtype: "m.file",
                }),
            );
        });

        it("should default to name 'Attachment' if file doesn't have a name", async () => {
            vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/file" });
            const file = new File([], "", { type: "text/plain" });
            await contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined);
            expect(client.sendMessage).toHaveBeenCalledWith(
                roomId,
                null,
                expect.objectContaining({
                    url: "mxc://server/file",
                    msgtype: "m.file",
                    body: "Attachment",
                }),
            );
        });

        it("should keep RoomUpload's total and loaded values up to date", async () => {
            vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/file" });
            const file = new File([], "", { type: "text/plain" });
            const prom = contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined);
            const [upload] = contentMessages.getCurrentUploads();

            expect(upload.loaded).toBe(0);
            expect(upload.total).toBe(file.size);
            await flushPromises();
            const { progressHandler } = vi.mocked(client.uploadContent).mock.calls[0][1]!;
            progressHandler!({ loaded: 123, total: 1234 });
            expect(upload.loaded).toBe(123);
            expect(upload.total).toBe(1234);
            await prom;
        });

        it("properly handles replies", async () => {
            vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/file" });
            const file = new File([], "fileName", { type: "image/jpeg" });
            const replyToEvent = mkEvent({
                type: "m.room.message",
                user: "@bob:test",
                room: roomId,
                content: {},
                event: true,
            });
            await contentMessages.sendContentToRoom(file, roomId, undefined, client, replyToEvent);
            expect(client.sendMessage).toHaveBeenCalledWith(
                roomId,
                null,
                expect.objectContaining({
                    "url": "mxc://server/file",
                    "msgtype": "m.image",
                    "m.mentions": {
                        user_ids: ["@bob:test"],
                    },
                }),
            );
        });

        it("adds the extra info to the info read from the file", async () => {
            vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/file" });
            const file = new File([new Uint8Array(64)], "GIF", { type: "image/gif" });
            await contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined, undefined, undefined, {
                "is_animated": true,
                "org.matrix.msc4230.is_animated": true,
            });
            expect(client.sendMessage).toHaveBeenCalledWith(
                roomId,
                null,
                expect.objectContaining({
                    body: "GIF",
                    msgtype: "m.image",
                    info: expect.objectContaining({
                        "w": 800,
                        "h": 600,
                        "mimetype": "image/gif",
                        "is_animated": true,
                        "org.matrix.msc4230.is_animated": true,
                    }),
                }),
            );
        });

        it("returns the content it sent, or nothing when it couldn't send it", async () => {
            vi.mocked(client.uploadContent).mockResolvedValueOnce({ content_uri: "mxc://server/file" });
            const file = new File([], "fileName", { type: "image/jpeg" });
            const sent = await contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined);
            expect(sent).toEqual(vi.mocked(client.sendMessage).mock.calls[0][2]);
            expect(sent).toMatchObject({ url: "mxc://server/file", msgtype: "m.image" });

            vi.mocked(client.uploadContent).mockRejectedValueOnce(new MatrixError({ errcode: "M_UNKNOWN" }, 500));
            vi.spyOn(Modal, "createDialog").mockReturnValue({} as ReturnType<typeof Modal.createDialog>);
            expect(await contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined)).toBeUndefined();
            vi.mocked(Modal.createDialog).mockRestore();
        });

        it("takes over an upload shown while its file was prepared, keeping it in the upload bar", async () => {
            vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/file" });
            const dispatch = vi.spyOn(dis, "dispatch");
            const prepared = contentMessages.prepareUpload(roomId, "GIF", "Preparing GIF…", undefined);
            expect(contentMessages.getCurrentUploads()).toEqual([prepared]);
            expect(prepared.preparingLabel).toBe("Preparing GIF…");
            expect(dispatch).toHaveBeenCalledWith({ action: Action.UploadStarted, upload: prepared });

            const file = new File([new Uint8Array(64)], "GIF", { type: "image/gif" });
            const sending = contentMessages.sendContentToRoom(
                file,
                roomId,
                undefined,
                client,
                undefined,
                undefined,
                undefined,
                undefined,
                prepared,
            );
            expect(contentMessages.getCurrentUploads()).toEqual([prepared]);
            expect(prepared.preparingLabel).toBeUndefined();
            expect(prepared.total).toBe(64);
            await sending;

            expect(client.sendMessage).toHaveBeenCalledWith(roomId, null, expect.objectContaining({ body: "GIF" }));
            expect(contentMessages.getCurrentUploads()).toEqual([]);
            dispatch.mockRestore();
        });

        it("ends a prepared upload whose file won't be sent", () => {
            const dispatch = vi.spyOn(dis, "dispatch");
            const prepared = contentMessages.prepareUpload(roomId, "GIF", "Preparing GIF…", undefined);

            contentMessages.discardPreparedUpload(prepared);

            expect(contentMessages.getCurrentUploads()).toEqual([]);
            expect(dispatch).toHaveBeenLastCalledWith({ action: Action.UploadCanceled, upload: prepared });
            dispatch.mockRestore();
        });

        it("leaves other uploads in the upload bar when one ends", async () => {
            const deferred = Promise.withResolvers<UploadResponse>();
            vi.mocked(client.uploadContent).mockReturnValue(deferred.promise);
            const prepared = contentMessages.prepareUpload(roomId, "GIF", "Preparing GIF…", undefined);
            const file = new File([], "fileName", { type: "application/pdf" });
            const sending = contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined);
            deferred.resolve({ content_uri: "mxc://server/file" });
            await sending;

            expect(contentMessages.getCurrentUploads()).toEqual([prepared]);
        });

        it("handles 413 error", async () => {
            vi.mocked(client.uploadContent).mockRejectedValue(
                new MatrixError(
                    {
                        errcode: "M_TOO_LARGE",
                        error: "File size limit exceeded",
                    },
                    413,
                ),
            );
            const file = new File([], "fileName", { type: "image/jpeg" });
            const dialogSpy = vi.spyOn(Modal, "createDialog");
            await contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined);
            expect(dialogSpy).toHaveBeenCalledWith(
                ErrorDialog,
                expect.objectContaining({
                    description: _t("upload_failed_size", { fileName: "fileName" }),
                }),
            );
            dialogSpy.mockRestore();
        });
    });

    describe("sendContentListToRoom", () => {
        it("sends each file as compressForSending made it, in order", async () => {
            vi.mocked(client.getMediaConfig).mockResolvedValue({});
            await contentMessages.ensureMediaConfigFetched(client);
            vi.mocked(doMaybeLocalRoomAction).mockImplementation(
                <T>(roomId: string, fn: (actualRoomId: string) => Promise<T>) => fn(roomId),
            );
            vi.spyOn(Modal, "createDialog").mockReturnValue({
                finished: Promise.resolve([true, true]),
                close: vi.fn(),
            } as unknown as ReturnType<typeof Modal.createDialog>);
            const send = vi.spyOn(contentMessages, "sendContentToRoom").mockResolvedValue(undefined);
            const screenshot = new File([new Uint8Array(5000)], "Screenshot.png", { type: "image/png" });
            const smaller = new File([new Uint8Array(300)], "Screenshot.jpg", { type: "image/jpeg" });
            const notes = new File(["notes"], "notes.txt", { type: "text/plain" });
            vi.mocked(compressForSending).mockImplementation(async (file) => (file === screenshot ? smaller : file));

            await contentMessages.sendContentListToRoom([screenshot, notes], roomId, undefined, undefined, client);
            await flushPromises();

            expect(compressForSending).toHaveBeenCalledWith(screenshot);
            expect(send.mock.calls.map(([file]) => file)).toEqual([smaller, notes]);
            vi.mocked(Modal.createDialog).mockRestore();
        });

        it("sends the file the upload dialog prepared with Compress images, without compressing it again", async () => {
            vi.mocked(client.getMediaConfig).mockResolvedValue({});
            await contentMessages.ensureMediaConfigFetched(client);
            vi.mocked(doMaybeLocalRoomAction).mockImplementation(
                <T>(roomId: string, fn: (actualRoomId: string) => Promise<T>) => fn(roomId),
            );
            const screenshot = new File([new Uint8Array(5000)], "Screenshot.png", { type: "image/png" });
            const prepared = new File([new Uint8Array(300)], "Screenshot.jpg", { type: "image/jpeg" });
            vi.spyOn(Modal, "createDialog").mockReturnValue({
                finished: Promise.resolve([true, false, undefined, Promise.resolve(prepared)]),
                close: vi.fn(),
            } as unknown as ReturnType<typeof Modal.createDialog>);
            const send = vi.spyOn(contentMessages, "sendContentToRoom").mockResolvedValue(undefined);
            vi.mocked(compressForSending).mockClear();

            await contentMessages.sendContentListToRoom([screenshot], roomId, undefined, undefined, client);
            await flushPromises();

            expect(compressForSending).not.toHaveBeenCalled();
            expect(send.mock.calls.map(([file]) => file)).toEqual([prepared]);
            vi.mocked(Modal.createDialog).mockRestore();
        });
    });

    describe("sendContentToRoom metadata", () => {
        const roomId = "!roomId:server";
        const file = new File(["text with metadata"], "notes.txt", { type: "text/plain" });
        const strippedFile = new File(["text"], "notes.txt", { type: "text/plain" });

        beforeEach(() => {
            vi.mocked(doMaybeLocalRoomAction).mockImplementation(
                <T>(roomId: string, fn: (actualRoomId: string) => Promise<T>) => fn(roomId),
            );
            vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/file" });
        });

        afterEach(async () => {
            vi.restoreAllMocks();
            vi.mocked(stripFileMetadata).mockReset();
            await SettingsStore.setValue("feature_strip_upload_metadata", null, SettingLevel.DEVICE, null);
        });

        it("removes metadata before uploading when the labs feature is enabled", async () => {
            await SettingsStore.setValue("feature_strip_upload_metadata", null, SettingLevel.DEVICE, true);
            vi.mocked(stripFileMetadata).mockResolvedValue(strippedFile);

            await contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined);

            expect(stripFileMetadata).toHaveBeenCalledWith(file);
            expect(client.uploadContent).toHaveBeenCalledWith(strippedFile, expect.anything());
            expect(client.sendMessage).toHaveBeenCalledWith(
                roomId,
                null,
                expect.objectContaining({ info: expect.objectContaining({ size: strippedFile.size }) }),
            );
        });

        it("uploads the original file when asked not to remove metadata", async () => {
            await contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined, undefined, false);

            expect(stripFileMetadata).not.toHaveBeenCalled();
            expect(client.uploadContent).toHaveBeenCalledWith(file, expect.anything());
        });

        it("does not remove metadata when the labs feature is disabled", async () => {
            await contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined);

            expect(stripFileMetadata).not.toHaveBeenCalled();
        });

        it("does not send the file if its metadata can't be removed", async () => {
            vi.mocked(stripFileMetadata).mockRejectedValue(new MetadataStripError("Not a JPEG"));
            const dialogSpy = vi.spyOn(Modal, "createDialog");

            await contentMessages.sendContentToRoom(file, roomId, undefined, client, undefined, undefined, true);

            expect(client.uploadContent).not.toHaveBeenCalled();
            expect(client.sendMessage).not.toHaveBeenCalled();
            expect(dialogSpy).toHaveBeenCalledWith(
                ErrorDialog,
                expect.objectContaining({
                    description: _t("upload_failed_metadata", {
                        fileName: "notes.txt",
                        option: _t("upload_file|strip_metadata"),
                    }),
                }),
            );
        });
    });

    describe("getCurrentUploads", () => {
        const file1 = new File([], "file1");
        const file2 = new File([], "file2");
        const roomId = "!roomId:server";

        beforeEach(() => {
            vi.mocked(doMaybeLocalRoomAction).mockImplementation(
                <T>(roomId: string, fn: (actualRoomId: string) => Promise<T>) => fn(roomId),
            );
        });

        it("should return only uploads for the given relation", async () => {
            const relation = {
                rel_type: RelationType.Thread,
                event_id: "!threadId:server",
            };
            const p1 = contentMessages.sendContentToRoom(file1, roomId, relation, client, undefined);
            const p2 = contentMessages.sendContentToRoom(file2, roomId, undefined, client, undefined);

            const uploads = contentMessages.getCurrentUploads(relation);
            expect(uploads).toHaveLength(1);
            expect(uploads[0].relation).toEqual(relation);
            expect(uploads[0].fileName).toEqual("file1");
            await Promise.all([p1, p2]);
        });

        it("should return only uploads for no relation when not passed one", async () => {
            const relation = {
                rel_type: RelationType.Thread,
                event_id: "!threadId:server",
            };
            const p1 = contentMessages.sendContentToRoom(file1, roomId, relation, client, undefined);
            const p2 = contentMessages.sendContentToRoom(file2, roomId, undefined, client, undefined);

            const uploads = contentMessages.getCurrentUploads();
            expect(uploads).toHaveLength(1);
            expect(uploads[0].relation).toEqual(undefined);
            expect(uploads[0].fileName).toEqual("file2");
            await Promise.all([p1, p2]);
        });
    });

    describe("cancelUpload", () => {
        it("should cancel in-flight upload", async () => {
            const deferred = Promise.withResolvers<UploadResponse>();
            vi.mocked(client.uploadContent).mockReturnValue(deferred.promise);
            const file1 = new File([], "file1");
            const prom = contentMessages.sendContentToRoom(file1, roomId, undefined, client, undefined);
            await flushPromises();
            const { abortController } = vi.mocked(client.uploadContent).mock.calls[0][1]!;
            expect(abortController!.signal.aborted).toBeFalsy();
            const [upload] = contentMessages.getCurrentUploads();
            contentMessages.cancelUpload(upload);
            expect(abortController!.signal.aborted).toBeTruthy();
            deferred.resolve({} as UploadResponse);
            await prom;
        });
    });
});

describe("uploadFile", () => {
    let client: MatrixClient;

    beforeEach(() => {
        vi.clearAllMocks();
        client = createTestClient();
    });

    it("should not encrypt the file if the room isn't encrypted", async () => {
        vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/file" });
        const progressHandler = vi.fn();
        const file = new Blob([]);

        const res = await uploadFile(client, "!roomId:server", file, progressHandler);

        expect(res.url).toBe("mxc://server/file");
        expect(res.file).toBeFalsy();
        expect(encrypt.encryptAttachment).not.toHaveBeenCalled();
        expect(client.uploadContent).toHaveBeenCalledWith(file, expect.objectContaining({ progressHandler }));
    });

    it("should encrypt the file if the room is encrypted", async () => {
        vi.spyOn(client.getCrypto()!, "isEncryptionEnabledInRoom").mockResolvedValue(true);
        vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/file" });
        vi.mocked(encrypt.encryptAttachment).mockResolvedValue({
            data: new ArrayBuffer(123),
            info: {} as IEncryptedFile,
        });
        const progressHandler = vi.fn();
        const file = new Blob(["123"]);

        const res = await uploadFile(client, "!roomId:server", file, progressHandler);

        expect(res.url).toBeFalsy();
        expect(res.file).toEqual(
            expect.objectContaining({
                url: "mxc://server/file",
            }),
        );
        expect(encrypt.encryptAttachment).toHaveBeenCalled();
        expect(client.uploadContent).toHaveBeenCalledWith(
            expect.any(Blob),
            expect.objectContaining({
                progressHandler,
                includeFilename: false,
                type: "application/octet-stream",
            }),
        );
        expect(vi.mocked(client.uploadContent).mock.calls[0][0]).not.toBe(file);
    });

    it("should keep the uploaded file so it does not have to be downloaded again", async () => {
        clearUploadedMediaCache();
        vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/plain" });
        const file = new Blob(["hello"]);

        await uploadFile(client, "!roomId:server", file);

        expect(queryUploadedMediaCache("mxc://server/plain")).toBe(file);
    });

    it("should keep the plaintext of an encrypted upload rather than the ciphertext", async () => {
        clearUploadedMediaCache();
        vi.spyOn(client.getCrypto()!, "isEncryptionEnabledInRoom").mockResolvedValue(true);
        vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/encrypted" });
        vi.mocked(encrypt.encryptAttachment).mockResolvedValue({
            data: new ArrayBuffer(123),
            info: {} as IEncryptedFile,
        });
        const file = new Blob(["hello"]);

        await uploadFile(client, "!roomId:server", file);

        expect(queryUploadedMediaCache("mxc://server/encrypted")).toBe(file);
    });

    it("should throw UploadCanceledError upon aborting the upload", async () => {
        vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://foo/bar" });
        const file = new Blob([]);
        const controller = new AbortController();
        controller.abort();

        await expect(uploadFile(client, "!roomId:server", file, undefined, controller)).rejects.toThrow(
            UploadCanceledError,
        );
    });
});

describe("sendContentListToRoom metadata choice", () => {
    const roomId = "!roomId:server";
    let client: MatrixClient;
    let contentMessages: ContentMessages;

    /** Answers each upload dialog in turn with the given results. */
    function answerDialogs(...results: [boolean, boolean, boolean | undefined][]): void {
        vi.spyOn(Modal, "createDialog").mockImplementation((component: unknown) => {
            if (component === UploadConfirmDialog) {
                return { finished: Promise.resolve(results.shift()) } as any;
            }
            return { finished: new Promise(() => {}), close: vi.fn() } as any;
        });
    }

    function stripMetadataArguments(): unknown[] {
        return vi.mocked(contentMessages.sendContentToRoom).mock.calls.map((call) => call[6]);
    }

    beforeEach(() => {
        client = createTestClient();
        vi.mocked(client.getMediaConfig).mockResolvedValue({});
        vi.mocked(doMaybeLocalRoomAction).mockImplementation(
            <T>(roomId: string, fn: (actualRoomId: string) => Promise<T>) => fn(roomId),
        );
        contentMessages = new ContentMessages();
        vi.spyOn(contentMessages, "sendContentToRoom").mockResolvedValue(undefined);
    });

    afterEach(async () => {
        vi.restoreAllMocks();
        await SettingsStore.setValue("feature_strip_upload_metadata", null, SettingLevel.DEVICE, null);
    });

    const files = (): File[] => [
        new File(["a"], "a.jpg", { type: "image/jpeg" }),
        new File(["b"], "b.jpg", { type: "image/jpeg" }),
    ];

    it("passes the choice made for each file", async () => {
        answerDialogs([true, false, false], [true, false, true]);
        await contentMessages.sendContentListToRoom(files(), roomId, undefined, undefined, client);
        expect(stripMetadataArguments()).toEqual([false, true]);
    });

    it("applies the last choice to files sent with Upload all", async () => {
        answerDialogs([true, true, false]);
        await contentMessages.sendContentListToRoom(files(), roomId, undefined, undefined, client);
        expect(stripMetadataArguments()).toEqual([false, false]);
    });

    it("does not remove metadata when the dialog offers no choice and the labs feature is disabled", async () => {
        answerDialogs([true, false, undefined], [true, false, undefined]);
        await contentMessages.sendContentListToRoom(files(), roomId, undefined, undefined, client);
        expect(stripMetadataArguments()).toEqual([false, false]);
    });

    it("removes metadata when the dialog offers no choice and the labs feature is enabled", async () => {
        await SettingsStore.setValue("feature_strip_upload_metadata", null, SettingLevel.DEVICE, true);
        answerDialogs([true, false, undefined], [true, false, undefined]);
        await contentMessages.sendContentListToRoom(files(), roomId, undefined, undefined, client);
        expect(stripMetadataArguments()).toEqual([true, true]);
    });
});
