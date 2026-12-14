/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { EventType, MatrixEvent } from "matrix-js-sdk/src/matrix";
import { VideoNoteBodyViewState, VideoNoteCorner, VideoNotePlaybackState } from "@element-hq/web-shared-components";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, stubClient } from "test-utils";

import SettingsStore from "../../../settings/SettingsStore";
import { type Media, mediaFromContent } from "../../../customisations/Media";
import { PlaybackManager } from "../../../audio/PlaybackManager";
import { type MediaEventHelper } from "../../../utils/MediaEventHelper";
import {
    getVideoNoteUpload,
    type VideoNoteUpload,
    VideoNoteUploadEvent,
} from "../../../telement/video-notes/VideoNoteUpload";
import { pauseVideoNotes, playVideoNote } from "../../../telement/video-notes/videoNotePlayback";
import { MessagePlayer } from "../../../telement/player/MessagePlayer";
import { VideoNoteBodyViewModel, type VideoNoteBodyViewModelProps } from "./VideoNoteBodyViewModel";

vi.mock("../../../customisations/Media", () => ({
    mediaFromContent: vi.fn(),
}));
vi.mock("../../../telement/video-notes/VideoNoteUpload", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../../telement/video-notes/VideoNoteUpload")>()),
    getVideoNoteUpload: vi.fn(),
}));
vi.mock("../../../telement/player/MessagePlayer", () => ({
    MessagePlayer: { instance: { followVideoNote: vi.fn(), forgetVideoNote: vi.fn() } },
}));

describe("VideoNoteBodyViewModel", () => {
    let autoplayVideo: boolean;
    let autoplayWatcher: ((...args: [unknown, unknown, unknown, unknown, boolean]) => void) | undefined;
    let playbackSpeed: number;
    let playbackSpeedWatcher: (() => void) | undefined;
    const viewModels: VideoNoteBodyViewModel[] = [];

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
                "info": { w: 512, h: 512, duration: 7000, mimetype: "video/mp4" },
                ...content,
            },
        });

    const createHelper = (
        decryptSource: () => Promise<string | null> = () => Promise.resolve("blob:note"),
        decryptThumbnail: () => Promise<string | null> = () => Promise.resolve("blob:poster"),
    ): MediaEventHelper =>
        ({
            media: { isEncrypted: true },
            thumbnailUrl: {
                get value() {
                    return decryptThumbnail();
                },
            },
            sourceUrl: {
                get value() {
                    return decryptSource();
                },
            },
        }) as unknown as MediaEventHelper;

    /** A note on screen, as the view reports once it is laid out. */
    const createVm = (props: Partial<VideoNoteBodyViewModelProps> = {}, onScreen = true): VideoNoteBodyViewModel => {
        const vm = new VideoNoteBodyViewModel({ mxEvent: createEvent(), mediaVisible: true, ...props });
        viewModels.push(vm);
        if (onScreen) vm.onVisibilityChange(true, true);
        return vm;
    };

    beforeEach(() => {
        stubClient();
        autoplayVideo = true;
        playbackSpeed = 1;
        const originalGetValue = SettingsStore.getValue;
        vi.spyOn(SettingsStore, "getValue").mockImplementation((setting, ...args) => {
            if (setting === "autoplayVideo") return autoplayVideo;
            if (setting === "VoiceMessages.playbackSpeed") return playbackSpeed;
            return originalGetValue(setting, ...args);
        });
        vi.spyOn(SettingsStore, "watchSetting").mockImplementation((name, _roomId, callback) => {
            if (name === "autoplayVideo") autoplayWatcher = callback as typeof autoplayWatcher;
            if (name === "VoiceMessages.playbackSpeed") playbackSpeedWatcher = callback as () => void;
            return `video-note-test-watch-${name}`;
        });
        vi.spyOn(SettingsStore, "unwatchSetting").mockImplementation(vi.fn());
        vi.spyOn(PlaybackManager.instance, "pauseAllExcept").mockImplementation(vi.fn());
        vi.mocked(getVideoNoteUpload).mockReturnValue(undefined);
        vi.mocked(mediaFromContent).mockImplementation(
            (content) =>
                ({
                    isEncrypted: !!content.file,
                    srcHttp: "https://server/note.mp4",
                    hasThumbnail: true,
                    thumbnailHttp: "https://server/note.jpg",
                }) as unknown as Media,
        );
    });

    afterEach(() => {
        viewModels.splice(0).forEach((vm) => vm.dispose());
        vi.restoreAllMocks();
        vi.clearAllMocks();
    });

    it("hides media until the user reveals it", () => {
        const onPreviewClick = vi.fn();
        const vm = createVm({ mediaVisible: false, onPreviewClick });

        expect(vm.getSnapshot()).toMatchObject({ state: VideoNoteBodyViewState.HIDDEN, diameter: 280 });
        vm.onPreviewClick();
        expect(onPreviewClick).toHaveBeenCalledTimes(1);
    });

    it("neither loops nor decrypts on screen while media is hidden", async () => {
        const decryptSource = vi.fn(() => Promise.resolve("blob:note"));
        const decryptThumbnail = vi.fn(() => Promise.resolve("blob:poster"));
        const vm = createVm({
            mediaVisible: false,
            mxEvent: createEvent({ url: undefined, file: { url: "mxc://server/note" } }),
            mediaEventHelper: createHelper(decryptSource, decryptThumbnail),
        });
        await flushPromises();
        expect(decryptSource).not.toHaveBeenCalled();
        expect(decryptThumbnail).not.toHaveBeenCalled();

        vm.setMediaVisible(true);
        await flushPromises();

        expect(vm.getSnapshot()).toMatchObject({ src: "blob:note", poster: "blob:poster", loopPreview: true });
    });

    it("doesn't play with sound while media is hidden, and stops once it is hidden", async () => {
        const event = createEvent();
        const vm = createVm({ mxEvent: event, mediaVisible: false });

        expect(playVideoNote(event)).toBe(true);
        await flushPromises();
        expect(vm.playing).toBe(false);
        expect(MessagePlayer.instance.followVideoNote).not.toHaveBeenCalled();

        vm.setMediaVisible(true);
        await vm.onToggle();
        vm.setMediaVisible(false);

        expect(vm.playing).toBe(false);
        expect(MessagePlayer.instance.forgetVideoNote).toHaveBeenCalledWith(vm);
    });

    describe("before a click", () => {
        it("is 280px and loops silently while on screen, showing its length", () => {
            const vm = createVm();

            expect(vm.getSnapshot()).toMatchObject({
                state: VideoNoteBodyViewState.READY,
                diameter: 280,
                src: "https://server/note.mp4",
                poster: "https://server/note.jpg",
                loopPreview: true,
                playbackState: VideoNotePlaybackState.PREVIEW,
                durationLabel: "0:07",
                toggleLabel: "Play video message",
                upload: undefined,
                floating: undefined,
            });
        });

        it("stops looping off screen and in a hidden window", () => {
            const vm = createVm();

            vm.onVisibilityChange(false, true);
            expect(vm.getSnapshot().loopPreview).toBe(false);
            vm.onVisibilityChange(true, false);
            expect(vm.getSnapshot().loopPreview).toBe(false);
            vm.onVisibilityChange(true, true);
            expect(vm.getSnapshot().loopPreview).toBe(true);
        });

        it("only loops while hovered when video messages don't autoplay, as under reduced motion", () => {
            autoplayVideo = false;
            const vm = createVm();
            expect(vm.getSnapshot().loopPreview).toBe(false);

            vm.onHoverChange(true);
            expect(vm.getSnapshot().loopPreview).toBe(true);
            vm.onHoverChange(false);
            expect(vm.getSnapshot().loopPreview).toBe(false);
        });

        it("follows the autoplay setting as it changes", () => {
            const vm = createVm();
            autoplayWatcher!(null, null, null, null, false);
            expect(vm.getSnapshot().loopPreview).toBe(false);
        });

        it("learns its length from the video when the event has none", () => {
            const vm = createVm({ mxEvent: createEvent({ info: { w: 512, h: 512 } }) });
            expect(vm.getSnapshot().durationLabel).toBeUndefined();

            vm.onTimeUpdate(1, 9);

            expect(vm.getSnapshot()).toMatchObject({ durationLabel: "0:09", progress: 0 });
        });

        it("never plays when interaction is inhibited or it is exported", () => {
            const vm = createVm({ inhibitInteraction: true });
            expect(vm.getSnapshot().loopPreview).toBe(false);
            void vm.onToggle();
            expect(vm.getSnapshot().playbackState).toBe(VideoNotePlaybackState.PREVIEW);

            const exported = createVm({ forExport: true });
            expect(exported.getSnapshot()).toMatchObject({ loopPreview: false, src: "mxc://server/note" });
        });
    });

    describe("for the player", () => {
        it("joins the player as it plays with sound, and leaves it as it stops", async () => {
            const vm = createVm();
            expect([vm.event.getId(), vm.durationSeconds, vm.playing]).toEqual(["$note:server", 7, false]);

            await vm.onToggle();
            expect(vm.playing).toBe(true);
            expect(MessagePlayer.instance.followVideoNote).toHaveBeenCalledWith(vm);

            vm.onStop();
            expect(MessagePlayer.instance.forgetVideoNote).toHaveBeenCalledWith(vm);
        });

        it("pauses, plays on, moves and stops as the player's pane asks", async () => {
            const vm = createVm();
            await vm.onToggle();
            vm.onTimeUpdate(2, 7);

            vm.pause();
            expect(vm.playing).toBe(false);
            vm.resume();
            expect(vm.getSnapshot().playbackState).toBe(VideoNotePlaybackState.PLAYING);
            expect(vm.currentTimeSeconds).toBe(2);

            vm.seekTo(5);
            expect(vm.getSnapshot()).toMatchObject({ seek: { seconds: 5, key: 1 }, progress: 5 / 7 });
            vm.seekTo(5);
            expect(vm.getSnapshot().seek).toEqual({ seconds: 5, key: 2 });

            vm.stop();
            expect(vm.getSnapshot()).toMatchObject({ playbackState: VideoNotePlaybackState.PREVIEW, seek: undefined });
            vm.seekTo(1);
            expect(vm.getSnapshot().seek).toBeUndefined();
        });

        it("plays on when a tile showing it again brings a helper of its own, and moves to it once it stops", async () => {
            const event = createEvent({ url: undefined, file: { url: "mxc://server/note" } });
            const vm = createVm({ mxEvent: event, mediaEventHelper: createHelper() });
            await flushPromises();
            await vm.onToggle();

            vm.setEvent(
                event,
                createHelper(
                    () => Promise.resolve("blob:tile-note"),
                    () => Promise.resolve("blob:tile-poster"),
                ),
            );
            expect(vm.playing).toBe(true);
            expect(vm.getSnapshot().src).toBe("blob:note");

            vm.stop();
            await flushPromises();

            expect(vm.getSnapshot()).toMatchObject({ src: "blob:tile-note", poster: "blob:tile-poster" });
        });

        it("drops a tile's helper for the message it showed before", async () => {
            const event = createEvent({ url: undefined, file: { url: "mxc://server/note" } });
            const vm = createVm({ mxEvent: event, mediaEventHelper: createHelper() });
            await flushPromises();
            await vm.onToggle();

            vm.setEvent(
                event,
                createHelper(() => Promise.resolve("blob:tile-note")),
            );
            vm.setEvent(
                createEvent({ url: undefined, file: { url: "mxc://server/other" } }),
                createHelper(() => Promise.resolve("blob:other")),
            );
            await flushPromises();
            await vm.onToggle();
            vm.stop();
            await flushPromises();

            expect(vm.getSnapshot().src).toBe("blob:other");
        });

        it("destroys a helper it owns once it moves to a tile's, and leaves the tile's to the tile", async () => {
            const event = createEvent({ url: undefined, file: { url: "mxc://server/note" } });
            const owned = { ...createHelper(), destroy: vi.fn() } as unknown as MediaEventHelper;
            const tiles = { ...createHelper(), destroy: vi.fn() } as unknown as MediaEventHelper;
            const vm = createVm({ mxEvent: event, mediaEventHelper: owned, ownsMediaEventHelper: true });
            await flushPromises();
            await vm.onToggle();

            vm.setEvent(event, tiles);
            vm.stop();
            expect(owned.destroy).toHaveBeenCalled();

            vm.dispose();
            expect(tiles.destroy).not.toHaveBeenCalled();
        });

        it("destroys a helper it owns as it goes, as one the player made for it", () => {
            const helper = { ...createHelper(), destroy: vi.fn() } as unknown as MediaEventHelper;
            const vm = createVm({ mediaEventHelper: helper, ownsMediaEventHelper: true });

            vm.dispose();

            expect(helper.destroy).toHaveBeenCalled();
        });
    });

    describe("playing with sound", () => {
        it("grows to 360px and counts the time played, pausing other media", async () => {
            const vm = createVm();

            await vm.onToggle();
            vm.onTimeUpdate(2.8, 7);

            expect(PlaybackManager.instance.pauseAllExcept).toHaveBeenCalled();
            expect(vm.getSnapshot()).toMatchObject({
                diameter: 360,
                playbackState: VideoNotePlaybackState.PLAYING,
                durationLabel: "0:02",
                progress: expect.closeTo(0.4),
                toggleLabel: "Pause video message",
            });

            await vm.onToggle();
            expect(vm.getSnapshot()).toMatchObject({
                diameter: 360,
                playbackState: VideoNotePlaybackState.PAUSED,
                toggleLabel: "Play video message",
            });
            await vm.onToggle();
            expect(vm.getSnapshot().playbackState).toBe(VideoNotePlaybackState.PLAYING);
        });

        it("shows its length and the time played in whole seconds, dropping partial ones as videos do", async () => {
            const vm = createVm({ mxEvent: createEvent({ info: { duration: 59600 } }) });
            expect(vm.getSnapshot().durationLabel).toBe("0:59");

            await vm.onToggle();
            vm.onTimeUpdate(59.6, 59.6);

            expect(vm.getSnapshot().durationLabel).toBe("0:59");
        });

        it("plays at the speed voice messages play at, following the player's speed menu", async () => {
            playbackSpeed = 1.5;
            const vm = createVm();
            expect(vm.getSnapshot().playbackSpeed).toBeUndefined();

            await vm.onToggle();
            expect(vm.getSnapshot().playbackSpeed).toBe(1.5);

            playbackSpeed = 2;
            playbackSpeedWatcher!();
            expect(vm.getSnapshot().playbackSpeed).toBe(2);

            await vm.onToggle();
            expect(vm.getSnapshot()).toMatchObject({ playbackState: VideoNotePlaybackState.PAUSED, playbackSpeed: 2 });
            vm.onStop();
            expect(vm.getSnapshot().playbackSpeed).toBeUndefined();
        });

        it("is paused by other media starting", async () => {
            const vm = createVm();
            await vm.onToggle();

            pauseVideoNotes();

            expect(vm.getSnapshot().playbackState).toBe(VideoNotePlaybackState.PAUSED);
        });

        it("pauses the note that played before it", async () => {
            const first = createVm();
            const second = createVm({ mxEvent: createEvent() });
            vi.mocked(PlaybackManager.instance.pauseAllExcept).mockImplementation(() => pauseVideoNotes());

            await first.onToggle();
            await second.onToggle();

            expect(first.getSnapshot().playbackState).toBe(VideoNotePlaybackState.PAUSED);
            expect(second.getSnapshot().playbackState).toBe(VideoNotePlaybackState.PLAYING);
        });

        it("stays within the size pictures are capped at, as in the pinned messages card", async () => {
            const vm = createVm({ maxDiameter: 150 });
            expect(vm.getSnapshot().diameter).toBe(150);

            await vm.onToggle();
            expect(vm.getSnapshot()).toMatchObject({ diameter: 150, playbackState: VideoNotePlaybackState.PLAYING });

            vm.setMaxDiameter(undefined);
            expect(vm.getSnapshot().diameter).toBe(360);
        });

        it("goes back to its size at the end and tells the player, which keeps it while the next message loads", async () => {
            const vm = createVm();
            const onEnd = vi.fn();
            vm.subscribeToEnd(onEnd);
            await vm.onToggle();

            vm.onEnded();

            expect(vm.getSnapshot()).toMatchObject({ diameter: 280, playbackState: VideoNotePlaybackState.PREVIEW });
            expect(onEnd).toHaveBeenCalledTimes(1);
            expect(MessagePlayer.instance.forgetVideoNote).not.toHaveBeenCalled();

            // Played again from the player's pane, it starts over
            vm.resume();
            await flushPromises();
            expect(vm.getSnapshot()).toMatchObject({ playbackState: VideoNotePlaybackState.PLAYING, progress: 0 });
        });

        it("plays from the start when the message before it ends", async () => {
            const event = createEvent();
            const vm = createVm({ mxEvent: event });

            expect(playVideoNote(event)).toBe(true);
            await flushPromises();

            expect(vm.getSnapshot().playbackState).toBe(VideoNotePlaybackState.PLAYING);
            vm.dispose();
            expect(playVideoNote(event)).toBe(false);
        });

        it("floats in the corner it was last dragged to while scrolled away, and stops from there", async () => {
            const vm = createVm();
            await vm.onToggle();

            vm.onVisibilityChange(false, true);
            expect(vm.getSnapshot().floating).toEqual({
                corner: VideoNoteCorner.TOP_RIGHT,
                stopLabel: "Stop video message",
            });

            vm.onFloatingCornerChange(VideoNoteCorner.BOTTOM_LEFT);
            expect(vm.getSnapshot().floating?.corner).toBe(VideoNoteCorner.BOTTOM_LEFT);
            const next = createVm();
            await next.onToggle();
            next.onVisibilityChange(false, true);
            expect(next.getSnapshot().floating?.corner).toBe(VideoNoteCorner.BOTTOM_LEFT);
            vm.onFloatingCornerChange(VideoNoteCorner.TOP_RIGHT);

            vm.onVisibilityChange(true, true);
            expect(vm.getSnapshot().floating).toBeUndefined();
            vm.onVisibilityChange(false, true);
            vm.onStop();
            expect(vm.getSnapshot()).toMatchObject({
                playbackState: VideoNotePlaybackState.PREVIEW,
                floating: undefined,
            });
        });

        it("doesn't float when it isn't playing", () => {
            const vm = createVm();
            vm.onVisibilityChange(false, true);
            expect(vm.getSnapshot().floating).toBeUndefined();
        });
    });

    describe("in an encrypted room", () => {
        it("decrypts the thumbnail at once and the video once it has to loop", async () => {
            const decryptSource = vi.fn(() => Promise.resolve("blob:note"));
            const vm = createVm(
                {
                    mxEvent: createEvent({ url: undefined, file: { url: "mxc://server/note" } }),
                    mediaEventHelper: createHelper(decryptSource),
                },
                false,
            );
            vm.loadInitialMediaIfVisible();
            await flushPromises();
            expect(vm.getSnapshot()).toMatchObject({ poster: "blob:poster", src: undefined });
            expect(decryptSource).not.toHaveBeenCalled();

            vm.onVisibilityChange(true, true);
            await flushPromises();

            expect(vm.getSnapshot()).toMatchObject({ src: "blob:note", loopPreview: true });
        });

        it("decrypts the thumbnail once the user reveals hidden media", async () => {
            const vm = createVm(
                {
                    mxEvent: createEvent({ url: undefined, file: { url: "mxc://server/note" } }),
                    mediaEventHelper: createHelper(),
                    mediaVisible: false,
                },
                false,
            );
            expect(vm.getSnapshot().state).toBe(VideoNoteBodyViewState.HIDDEN);

            vm.setMediaVisible(true);
            await flushPromises();

            expect(vm.getSnapshot()).toMatchObject({ state: VideoNoteBodyViewState.READY, poster: "blob:poster" });
        });

        it("shows an error when the thumbnail can't be decrypted", async () => {
            const helper = {
                ...createHelper(),
                thumbnailUrl: {
                    get value() {
                        return Promise.reject(new Error("no key"));
                    },
                },
            } as unknown as MediaEventHelper;
            const vm = createVm({
                mxEvent: createEvent({ url: undefined, file: { url: "mxc://server/note" } }),
                mediaEventHelper: helper,
            });

            await flushPromises();

            expect(vm.getSnapshot().state).toBe(VideoNoteBodyViewState.ERROR);
        });

        it("decrypts the video when clicked, showing a spinner meanwhile", async () => {
            autoplayVideo = false;
            let finish!: (url: string) => void;
            const vm = createVm({
                mxEvent: createEvent({ url: undefined, file: { url: "mxc://server/note" } }),
                mediaEventHelper: createHelper(() => new Promise((resolve) => (finish = resolve))),
            });

            const playing = vm.onToggle();
            expect(vm.getSnapshot().state).toBe(VideoNoteBodyViewState.LOADING);
            finish("blob:note");
            await playing;

            expect(vm.getSnapshot()).toMatchObject({ src: "blob:note", playbackState: VideoNotePlaybackState.PLAYING });
        });

        it("doesn't start once decrypted if the player no longer wants it", async () => {
            autoplayVideo = false;
            let finish!: (url: string) => void;
            const vm = createVm({
                mxEvent: createEvent({ url: undefined, file: { url: "mxc://server/note" } }),
                mediaEventHelper: createHelper(() => new Promise((resolve) => (finish = resolve))),
            });
            const cancel = new AbortController();

            const playing = vm.playFromStart(cancel.signal);
            cancel.abort();
            finish("blob:note");
            await playing;

            expect(vm.getSnapshot()).toMatchObject({ src: "blob:note", playbackState: VideoNotePlaybackState.PREVIEW });
            expect(MessagePlayer.instance.followVideoNote).not.toHaveBeenCalled();
        });

        it("shows an error when decrypting fails", async () => {
            autoplayVideo = false;
            const vm = createVm({
                mxEvent: createEvent({ url: undefined, file: { url: "mxc://server/note" } }),
                mediaEventHelper: createHelper(() => Promise.reject(new Error("no key"))),
            });

            await vm.onToggle();

            expect(vm.getSnapshot()).toMatchObject({
                state: VideoNoteBodyViewState.ERROR,
                errorLabel: "Error decrypting video",
            });
        });
    });

    describe("while this device sends it", () => {
        let upload: VideoNoteUpload & { emitUpdate: () => void; release: ReturnType<typeof vi.fn> };

        beforeEach(() => {
            const listeners = new Set<() => void>();
            const release = vi.fn();
            upload = {
                videoUrl: "blob:recording",
                thumbnailUrl: "blob:first-frame",
                state: "uploading",
                progress: 0.25,
                cancel: vi.fn(),
                use: vi.fn(() => release),
                on: vi.fn((_event, listener) => listeners.add(listener)),
                off: vi.fn((_event, listener) => listeners.delete(listener)),
                emitUpdate: () => listeners.forEach((listener) => listener()),
                release,
            } as unknown as typeof upload;
            vi.mocked(getVideoNoteUpload).mockReturnValue(upload);
        });

        const echo = (): MatrixEvent => createEvent({ url: undefined });

        it("plays the recording from memory with the upload's progress, and cancels it", () => {
            const vm = createVm({ mxEvent: echo() });

            expect(vm.getSnapshot()).toMatchObject({
                state: VideoNoteBodyViewState.READY,
                src: "blob:recording",
                poster: "blob:first-frame",
                loopPreview: true,
                upload: { progress: 0.25, cancelLabel: "Cancel sending" },
            });
            expect(upload.on).toHaveBeenCalledWith(VideoNoteUploadEvent.Update, expect.any(Function));

            Object.assign(upload, { progress: 0.75 });
            upload.emitUpdate();
            expect(vm.getSnapshot().upload?.progress).toBe(0.75);

            vm.onCancelUpload();
            expect(upload.cancel).toHaveBeenCalled();
        });

        it("stops playing with sound once its upload is cancelled", async () => {
            const vm = createVm({ mxEvent: echo() });
            await vm.onToggle();

            Object.assign(upload, { state: "cancelled" });
            upload.emitUpdate();

            expect(vm.getSnapshot().playbackState).toBe(VideoNotePlaybackState.PREVIEW);
            expect(MessagePlayer.instance.forgetVideoNote).toHaveBeenCalledWith(vm);
        });

        it("drops the ring once uploaded, and keeps the recording until it goes", () => {
            const vm = createVm({ mxEvent: echo() });
            Object.assign(upload, { state: "sent" });
            upload.emitUpdate();

            expect(vm.getSnapshot()).toMatchObject({ upload: undefined, src: "blob:recording" });
            vm.dispose();
            expect(upload.release).toHaveBeenCalled();
        });

        it("shows and loops even when media is hidden, as it is the user's own", () => {
            expect(createVm({ mxEvent: echo(), mediaVisible: false }).getSnapshot()).toMatchObject({
                state: VideoNoteBodyViewState.READY,
                loopPreview: true,
            });
        });
    });

    it("can't show a note left unsent from an earlier session, which has no file", () => {
        expect(createVm({ mxEvent: createEvent({ url: undefined }) }).getSnapshot().state).toBe(
            VideoNoteBodyViewState.ERROR,
        );
    });

    it("starts over with a new event, leaving the player", async () => {
        const vm = createVm();
        await vm.onToggle();

        vm.setEvent(createEvent({ info: { duration: 3000 } }));

        expect(vm.getSnapshot()).toMatchObject({
            playbackState: VideoNotePlaybackState.PREVIEW,
            durationLabel: "0:03",
        });
        expect(MessagePlayer.instance.forgetVideoNote).toHaveBeenCalledWith(vm);
    });
});
