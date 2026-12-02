/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { EventType, MatrixEvent } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type Media, mediaFromContent } from "../../../customisations/Media";
import { type MediaEventHelper } from "../../../utils/MediaEventHelper";
import { VideoNoteQuoteViewModel, type VideoNoteQuoteViewModelProps } from "./VideoNoteQuoteViewModel";

vi.mock("../../../customisations/Media", () => ({
    mediaFromContent: vi.fn(),
}));

describe("VideoNoteQuoteViewModel", () => {
    const viewModels: VideoNoteQuoteViewModel[] = [];

    const createEvent = (content: Record<string, unknown> = {}): MatrixEvent =>
        new MatrixEvent({
            type: EventType.RoomMessage,
            room_id: "!room:server",
            event_id: "$note:server",
            sender: "@alice:server",
            content: {
                "msgtype": "m.video",
                "body": "Video message.mp4",
                "url": "mxc://server/note",
                "org.interferolog.circle": true,
                "info": { w: 512, h: 512, duration: 7000, mimetype: "video/mp4", thumbnail_url: "mxc://server/still" },
                ...content,
            },
        });

    const createEncryptedEvent = (): MatrixEvent =>
        createEvent({ url: undefined, file: { url: "mxc://server/note" }, info: { mimetype: "video/mp4" } });

    const createHelper = (decryptThumbnail: () => Promise<string | null>): MediaEventHelper =>
        ({
            media: { isEncrypted: true },
            thumbnailUrl: {
                get value() {
                    return decryptThumbnail();
                },
            },
        }) as unknown as MediaEventHelper;

    const createVm = (props: Partial<VideoNoteQuoteViewModelProps> = {}): VideoNoteQuoteViewModel => {
        const vm = new VideoNoteQuoteViewModel({ mxEvent: createEvent(), mediaVisible: true, ...props });
        viewModels.push(vm);
        return vm;
    };

    const flushPromises = async (): Promise<void> => {
        for (let i = 0; i < 5; i++) await Promise.resolve();
    };

    beforeEach(() => {
        vi.mocked(mediaFromContent).mockImplementation(
            (content) =>
                ({
                    isEncrypted: !!content.file,
                    hasThumbnail: true,
                    thumbnailHttp: "https://server/still.jpg",
                }) as unknown as Media,
        );
    });

    afterEach(() => {
        viewModels.splice(0).forEach((vm) => vm.dispose());
        vi.restoreAllMocks();
    });

    it("calls the note a video message, beside its still", () => {
        const vm = createVm();

        expect(vm.getSnapshot()).toEqual({ label: "Video message", thumbnailSrc: "https://server/still.jpg" });
    });

    it("draws a plain circle for a note without a still", () => {
        vi.mocked(mediaFromContent).mockReturnValue({
            isEncrypted: false,
            hasThumbnail: false,
            thumbnailHttp: null,
        } as unknown as Media);

        expect(createVm().getSnapshot().thumbnailSrc).toBeUndefined();
    });

    it("decrypts the still of a note in an encrypted room", async () => {
        const decryptThumbnail = vi.fn().mockResolvedValue("blob:still");
        const vm = createVm({ mxEvent: createEncryptedEvent(), mediaEventHelper: createHelper(decryptThumbnail) });
        expect(vm.getSnapshot().thumbnailSrc).toBeUndefined();

        await vm.loadThumbnail();

        expect(decryptThumbnail).toHaveBeenCalledTimes(1);
        expect(vm.getSnapshot()).toEqual({ label: "Video message", thumbnailSrc: "blob:still" });
    });

    it("decrypts the still once", async () => {
        const decryptThumbnail = vi.fn().mockResolvedValue("blob:still");
        const vm = createVm({ mxEvent: createEncryptedEvent(), mediaEventHelper: createHelper(decryptThumbnail) });

        await vm.loadThumbnail();
        await vm.loadThumbnail();

        expect(decryptThumbnail).toHaveBeenCalledTimes(1);
    });

    it("keeps the plain circle when the still can't be decrypted", async () => {
        const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
        const vm = createVm({
            mxEvent: createEncryptedEvent(),
            mediaEventHelper: createHelper(() => Promise.reject(new Error("bad key"))),
        });

        await vm.loadThumbnail();

        expect(vm.getSnapshot()).toEqual({ label: "Video message", thumbnailSrc: undefined });
        expect(warn).toHaveBeenCalledWith("Unable to decrypt the still of a quoted video note: ", expect.any(Error));
    });

    it("draws a plain circle without decrypting while media is hidden, and the still once it is shown", async () => {
        const decryptThumbnail = vi.fn().mockResolvedValue("blob:still");
        const vm = createVm({
            mxEvent: createEncryptedEvent(),
            mediaEventHelper: createHelper(decryptThumbnail),
            mediaVisible: false,
        });

        await vm.loadThumbnail();
        expect(decryptThumbnail).not.toHaveBeenCalled();
        expect(vm.getSnapshot().thumbnailSrc).toBeUndefined();

        vm.setMediaVisible(true);
        await flushPromises();

        expect(vm.getSnapshot().thumbnailSrc).toBe("blob:still");
    });

    it("hides the still of an unencrypted note while media is hidden", () => {
        const vm = createVm({ mediaVisible: false });
        expect(vm.getSnapshot().thumbnailSrc).toBeUndefined();

        vm.setMediaVisible(true);
        expect(vm.getSnapshot().thumbnailSrc).toBe("https://server/still.jpg");

        vm.setMediaVisible(false);
        expect(vm.getSnapshot().thumbnailSrc).toBeUndefined();
    });

    it("decrypts the still again for another note, and ignores the first note's still", async () => {
        let resolveFirst!: (url: string) => void;
        const vm = createVm({
            mxEvent: createEncryptedEvent(),
            mediaEventHelper: createHelper(() => new Promise((resolve) => (resolveFirst = resolve))),
        });
        const loading = vm.loadThumbnail();

        vm.setEvent(
            createEncryptedEvent(),
            createHelper(() => Promise.resolve("blob:second")),
        );
        await flushPromises();
        resolveFirst("blob:first");
        await loading;

        expect(vm.getSnapshot().thumbnailSrc).toBe("blob:second");
    });

    it("leaves the snapshot alone when the quote goes while the still is decrypted", async () => {
        let resolveStill!: (url: string) => void;
        const vm = createVm({
            mxEvent: createEncryptedEvent(),
            mediaEventHelper: createHelper(() => new Promise((resolve) => (resolveStill = resolve))),
        });
        const listener = vi.fn();
        vm.subscribe(listener);
        const loading = vm.loadThumbnail();

        vm.dispose();
        resolveStill("blob:still");
        await loading;

        expect(listener).not.toHaveBeenCalled();
        expect(vm.getSnapshot().thumbnailSrc).toBeUndefined();
    });

    it("doesn't emit when the event, helper or media visibility stay the same", () => {
        const mxEvent = createEvent();
        const vm = createVm({ mxEvent });
        const listener = vi.fn();
        vm.subscribe(listener);

        vm.setEvent(mxEvent, undefined);
        vm.setMediaVisible(true);

        expect(listener).not.toHaveBeenCalled();
    });
});
