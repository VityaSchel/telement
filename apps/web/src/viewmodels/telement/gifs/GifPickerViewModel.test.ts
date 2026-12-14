/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setComposerReply } from "../../../telement/composer/composerReplies";
import { type Room } from "matrix-js-sdk/src/matrix";

import SettingsStore from "../../../settings/SettingsStore";
import { SettingLevel } from "../../../settings/SettingLevel";
import { TimelineRenderingType } from "../../../contexts/RoomContext";
import { GiphyError } from "../../../telement/gifs/GiphyError";
import { type GiphyGif } from "../../../telement/gifs/parseGiphyResponse";
import { type GiphyPage } from "../../../telement/gifs/GiphyClient";
import { SAVED_GIFS_EVENT_TYPE, type SavedGif } from "../../../telement/gifs/savedGifs";
import { GifDownloadError } from "../../../telement/gifs/downloadGifFile";
import { sendGif, sendSavedGif } from "../../../telement/gifs/sendGif";
import { showShortToast } from "../../../telement/toast/showShortToast";
import {
    makeRoom,
    persistAccountData,
    setAccountData,
    setUpStickerTestClient,
    type StickerTestClient,
} from "../../../telement/stickers/__mocks__/stickerTestClient";
import {
    GIF_EMOJI_SEARCHES,
    GifPickerViewModel,
    type GifPickerViewModelProps,
    SEARCH_DELAY_MS,
} from "./GifPickerViewModel";

const giphy = vi.hoisted(() => ({
    trending: vi.fn<(options: { offset?: number; signal?: AbortSignal }) => Promise<GiphyPage>>(),
    search: vi.fn<(query: string, options: { offset?: number; signal?: AbortSignal }) => Promise<GiphyPage>>(),
    constructed: vi.fn(),
}));

vi.mock("../../../telement/gifs/GiphyClient", () => ({
    GiphyClient: class {
        public constructor(...args: unknown[]) {
            giphy.constructed(...args);
        }
        public trending = giphy.trending;
        public search = giphy.search;
    },
}));
vi.mock("../../../telement/toast/showShortToast");
vi.mock("../../../telement/gifs/sendGif", () => ({
    sendGif: vi.fn(() => Promise.resolve(undefined)),
    sendSavedGif: vi.fn(() => Promise.resolve(undefined)),
}));

const CHAT = "!chat:example.org";

function giphyGif(id: string, extra: Partial<GiphyGif> = {}): GiphyGif {
    const preview = {
        url: `https://media.giphy.com/media/${id}/200.gif`,
        webp: `https://media.giphy.com/media/${id}/200.webp`,
        width: 356,
        height: 200,
    };
    const still = { url: `https://media.giphy.com/media/${id}/200_s.gif`, width: 356, height: 200 };
    return {
        id,
        title: `${id} GIF`,
        images: { fixed_height: preview, fixed_height_still: still },
        preview,
        still,
        ...extra,
    };
}

const page = (ids: string[], nextOffset: number | null = null): GiphyPage => ({
    gifs: ids.map((id) => giphyGif(id)),
    nextOffset,
});

const savedGif = (name: string, info: object = {}): SavedGif => ({
    url: `mxc://example.org/${name}`,
    body: "GIF",
    info: { mimetype: "image/gif", size: name.length, w: 480, h: 270, ...info },
});

describe("GifPickerViewModel", () => {
    let test: StickerTestClient;
    let chat: Room;
    let vm: GifPickerViewModel;
    const onFinished = vi.fn();

    const createVm = (props: Partial<GifPickerViewModelProps> = {}): GifPickerViewModel => {
        vm = new GifPickerViewModel({
            client: test.client,
            room: chat,
            timelineRenderingType: TimelineRenderingType.Room,
            apiKey: "test-key",
            onFinished,
            ...props,
        });
        return vm;
    };

    const shown = (): string[] => vm.getSnapshot().gifs.map((gif) => gif.label);

    const toasts = (): string[] => vi.mocked(showShortToast).mock.calls.map(([text]) => text);

    beforeEach(() => {
        test = setUpStickerTestClient();
        chat = makeRoom(test, CHAT, { name: "Movie night" });
        giphy.trending.mockResolvedValue(page(["dance", "cat", "dog"]));
        giphy.search.mockImplementation(async (query) => page([`${query}-1`, `${query}-2`]));
        vi.mocked(showShortToast).mockClear();
    });

    afterEach(() => {
        vm?.dispose();
        vi.useRealTimers();
        vi.restoreAllMocks();
        giphy.trending.mockReset();
        giphy.search.mockReset();
        giphy.constructed.mockReset();
        vi.mocked(sendGif).mockClear();
        vi.mocked(sendSavedGif).mockClear();
        onFinished.mockReset();
    });

    it("opens on Trending without GIFs of the user's own, then the emoji, each searching GIPHY for its word", async () => {
        createVm();

        expect(giphy.constructed).toHaveBeenCalledWith("test-key", { language: "en" });
        expect(vm.getSnapshot()).toMatchObject({
            selectedTab: "trending",
            status: "loading",
            gifs: [],
            showsSavedGifs: false,
        });
        expect(vm.getSnapshot().tabs.map((tab) => tab.id)).toEqual([
            "trending",
            ...GIF_EMOJI_SEARCHES.map(({ query }) => `emoji:${query}`),
        ]);
        expect(vm.getSnapshot().tabs[1]).toEqual({ id: "emoji:laugh", kind: "emoji", label: "laugh", emoji: "😂" });
        expect(GIF_EMOJI_SEARCHES.map(({ emoji }) => emoji)).toEqual(["😂", "😍", "👍", "😭", "🥳", "🔥", "🙏", "😮"]);

        await vi.waitFor(() => expect(vm.getSnapshot().status).toBe("ready"));
        expect(giphy.trending).toHaveBeenCalledTimes(1);
        expect(vm.getSnapshot().gifs[0]).toEqual({
            id: "0-dance",
            src: "https://media.giphy.com/media/dance/200.webp",
            stillSrc: "https://media.giphy.com/media/dance/200_s.gif",
            label: "dance GIF",
        });
        expect(vm.getSnapshot().more).toBe("none");
    });

    it("names a GIF by its description, else its title, else GIF, and shows a narrow one at its 200px width", async () => {
        const narrowPreview = { url: "https://media.giphy.com/media/tall/200.gif", width: 112, height: 200 };
        const wide = {
            url: "https://media.giphy.com/media/tall/200w.gif",
            webp: "https://x.giphy.com/w.webp",
            width: 200,
            height: 356,
        };
        const wideStill = { url: "https://media.giphy.com/media/tall/200w_s.gif", width: 200, height: 356 };
        giphy.trending.mockResolvedValue({
            gifs: [
                giphyGif("described", { altText: "A dog dancing" }),
                giphyGif("untitled", { title: "" }),
                giphyGif("tall", {
                    preview: narrowPreview,
                    images: { fixed_height: narrowPreview, fixed_width: wide, fixed_width_still: wideStill },
                }),
            ],
            nextOffset: null,
        });
        createVm();

        await vi.waitFor(() => expect(shown()).toEqual(["A dog dancing", "GIF", "tall GIF"]));
        expect(vm.getSnapshot().gifs[2]).toMatchObject({ src: wide.webp, stillSrc: wideStill.url });
    });

    it("opens on the user's GIFs when they have some, from their homeserver, without asking GIPHY", () => {
        setAccountData(test, SAVED_GIFS_EVENT_TYPE, {
            gifs: [savedGif("a", { thumbnail_url: "mxc://example.org/a-still" }), savedGif("bb")],
        });
        createVm();

        expect(vm.getSnapshot()).toMatchObject({
            selectedTab: "saved",
            status: "ready",
            more: "none",
            showsSavedGifs: true,
        });
        expect(vm.getSnapshot().tabs[0]).toEqual({ id: "saved", kind: "saved", label: "Your GIFs" });
        const [first, second] = vm.getSnapshot().gifs;
        expect(first.src).toContain("example.org/a");
        expect(first.stillSrc).toContain("example.org/a-still");
        // A copy without a thumbnail of its own shows the server's
        expect(second.stillSrc).toContain("example.org/bb");
        expect(giphy.trending).not.toHaveBeenCalled();
    });

    it("follows the user's GIFs as they change, leaving their list once it is empty", async () => {
        setAccountData(test, SAVED_GIFS_EVENT_TYPE, { gifs: [savedGif("a")] });
        createVm();

        setAccountData(test, SAVED_GIFS_EVENT_TYPE, { gifs: [savedGif("b"), savedGif("a")] });
        expect(vm.getSnapshot().gifs).toHaveLength(2);

        setAccountData(test, SAVED_GIFS_EVENT_TYPE, { gifs: [] });
        expect(vm.getSnapshot().selectedTab).toBe("trending");
        expect(vm.getSnapshot().tabs[0].id).toBe("trending");
        await vi.waitFor(() => expect(shown()).toEqual(["dance GIF", "cat GIF", "dog GIF"]));
    });

    it("shows each emoji's list, keeping the lists it loaded while the drawer is open", async () => {
        createVm();
        await vi.waitFor(() => expect(vm.getSnapshot().status).toBe("ready"));

        vm.selectTab("emoji:thumbs up");
        expect(vm.getSnapshot().status).toBe("loading");
        await vi.waitFor(() => expect(shown()).toEqual(["thumbs up-1 GIF", "thumbs up-2 GIF"]));
        vm.selectTab("trending");
        vm.selectTab("emoji:thumbs up");

        expect(shown()).toEqual(["thumbs up-1 GIF", "thumbs up-2 GIF"]);
        expect(giphy.search).toHaveBeenCalledTimes(1);
        expect(giphy.trending).toHaveBeenCalledTimes(1);
        vm.selectTab("emoji:unknown");
        expect(vm.getSnapshot().selectedTab).toBe("emoji:thumbs up");
    });

    it("searches after a pause in typing, once for each query, and at once on Enter", async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        createVm();

        vm.search("c");
        vm.search("ca");
        vm.search("cat ");
        expect(vm.getSnapshot()).toMatchObject({ query: "cat ", status: "loading" });
        vi.advanceTimersByTime(SEARCH_DELAY_MS - 1);
        expect(giphy.search).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(giphy.search).toHaveBeenCalledTimes(1);
        expect(giphy.search).toHaveBeenCalledWith("cat", expect.objectContaining({ offset: 0 }));
        await vi.waitFor(() => expect(shown()).toEqual(["cat-1 GIF", "cat-2 GIF"]));

        vm.search("cats");
        vm.search("cat");
        vi.advanceTimersByTime(SEARCH_DELAY_MS);
        expect(giphy.search).toHaveBeenCalledTimes(1);
        expect(shown()).toEqual(["cat-1 GIF", "cat-2 GIF"]);

        vm.search("dog");
        vm.submitSearch();
        expect(giphy.search).toHaveBeenLastCalledWith("dog", expect.anything());
        vi.advanceTimersByTime(SEARCH_DELAY_MS);
        expect(giphy.search).toHaveBeenCalledTimes(2);

        vm.search("");
        expect(vm.getSnapshot()).toMatchObject({ query: "", selectedTab: "trending" });
        await vi.waitFor(() => expect(shown()).toEqual(["dance GIF", "cat GIF", "dog GIF"]));
    });

    it("ends a search when a tab is picked", async () => {
        createVm();
        vm.search("cat");
        vm.submitSearch();

        vm.selectTab("emoji:fire");

        expect(vm.getSnapshot().query).toBe("");
        await vi.waitFor(() => expect(shown()).toEqual(["fire-1 GIF", "fire-2 GIF"]));
    });

    it("aborts the list loading when another one is asked for, and everything when it is closed", () => {
        giphy.trending.mockReturnValue(new Promise(() => {}));
        giphy.search.mockReturnValue(new Promise(() => {}));
        createVm();
        const trendingSignal = giphy.trending.mock.calls[0][0].signal!;

        vm.selectTab("emoji:love");
        expect(trendingSignal.aborted).toBe(true);
        const loveSignal = giphy.search.mock.calls[0][1].signal!;
        vm.dispose();

        expect(loveSignal.aborted).toBe(true);
    });

    it("loads further pages at the grid's end, saying when one fails, until there are no more", async () => {
        giphy.trending.mockResolvedValueOnce(page(["a", "b", "c"], 50));
        createVm();
        await vi.waitFor(() => expect(vm.getSnapshot().more).toBe("available"));

        giphy.trending.mockRejectedValueOnce(new GiphyError("unavailable", 503));
        vm.loadMore();
        expect(vm.getSnapshot().more).toBe("loading");
        expect(giphy.trending).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 50 }));
        await vi.waitFor(() => expect(vm.getSnapshot().more).toBe("failed"));

        giphy.trending.mockResolvedValueOnce(page(["d"], null));
        vm.retry();
        await vi.waitFor(() => expect(vm.getSnapshot().more).toBe("none"));
        expect(shown()).toEqual(["a GIF", "b GIF", "c GIF", "d GIF"]);
        expect(vm.getSnapshot().gifs.map((gif) => gif.id)).toEqual(["0-a", "1-b", "2-c", "3-d"]);
        vm.loadMore();
        expect(giphy.trending).toHaveBeenCalledTimes(3);
    });

    it.each([
        ["rateLimited", new GiphyError("rateLimited", 429)],
        ["offline", new GiphyError("offline")],
        ["unavailable", new GiphyError("unavailable", 500)],
        ["unavailable", new TypeError("Failed to fetch")],
        ["badKey", new GiphyError("badKey", 401)],
    ] as const)("says %s when GIPHY fails with %s, and tries again on Retry", async (status, error) => {
        giphy.trending.mockRejectedValueOnce(error);
        createVm();
        await vi.waitFor(() => expect(vm.getSnapshot().status).toBe(status));

        vm.retry();

        expect(vm.getSnapshot().status).toBe("loading");
        await vi.waitFor(() => expect(vm.getSnapshot().status).toBe("ready"));
        expect(giphy.trending).toHaveBeenCalledTimes(2);
    });

    it("says when a search finds nothing", async () => {
        giphy.search.mockResolvedValue(page([]));
        createVm();

        vm.search("xqzt");
        vm.submitSearch();

        await vi.waitFor(() => expect(vm.getSnapshot().status).toBe("noResults"));
    });

    it("loads a list that failed offline again once the device is back online", async () => {
        giphy.trending.mockRejectedValueOnce(new GiphyError("offline"));
        createVm();
        await vi.waitFor(() => expect(vm.getSnapshot().status).toBe("offline"));

        window.dispatchEvent(new Event("online"));

        await vi.waitFor(() => expect(vm.getSnapshot().status).toBe("ready"));
    });

    it("sends a GIF from GIPHY where the composer would, closing the drawer", async () => {
        const replyToEvent = { getId: () => "$reply" } as never;
        createVm({ threadId: "$thread", replyToEvent, timelineRenderingType: TimelineRenderingType.Thread });
        await vi.waitFor(() => expect(vm.getSnapshot().status).toBe("ready"));

        vm.send("1-cat");

        expect(sendGif).toHaveBeenCalledWith(chat, expect.objectContaining({ id: "cat" }), {
            threadId: "$thread",
            replyTo: replyToEvent,
            context: TimelineRenderingType.Thread,
        });
        expect(onFinished).toHaveBeenCalled();
        vm.send("unknown");
        expect(sendGif).toHaveBeenCalledTimes(1);
    });

    it("replies to what the composer replies to when a GIF is sent, from the docked drawer", async () => {
        const replyToEvent = { getId: () => "$reply" } as never;
        createVm({ threadId: "$thread", timelineRenderingType: TimelineRenderingType.Thread });
        await vi.waitFor(() => expect(vm.getSnapshot().status).toBe("ready"));
        setComposerReply(chat.roomId, "$thread", replyToEvent);

        vm.send("1-cat");
        setComposerReply(chat.roomId, "$thread");

        expect(sendGif).toHaveBeenCalledWith(chat, expect.objectContaining({ id: "cat" }), {
            threadId: "$thread",
            replyTo: replyToEvent,
            context: TimelineRenderingType.Thread,
        });
    });

    it("sends one of the user's GIFs from their homeserver", () => {
        setAccountData(test, SAVED_GIFS_EVENT_TYPE, { gifs: [savedGif("a")] });
        createVm();

        vm.send(vm.getSnapshot().gifs[0].id);

        expect(sendSavedGif).toHaveBeenCalledWith(
            chat,
            savedGif("a"),
            expect.objectContaining({ threadId: undefined }),
        );
        expect(onFinished).toHaveBeenCalled();
    });

    it("has a menu only on the user's GIFs, which removes one with a toast, as the message menu does", async () => {
        setAccountData(test, SAVED_GIFS_EVENT_TYPE, { gifs: [savedGif("a"), savedGif("bb"), savedGif("ccc")] });
        persistAccountData(test);
        createVm();
        const [, second] = vm.getSnapshot().gifs;

        // The list changes before the menu's choice: the choice still removes the GIF right-clicked
        setAccountData(test, SAVED_GIFS_EVENT_TYPE, { gifs: [savedGif("bb"), savedGif("ccc")] });
        vm.removeSavedGif(second.id);

        await vi.waitFor(() => expect(toasts()).toEqual(["GIF removed"]));
        expect(test.client.setAccountData).toHaveBeenCalledWith(SAVED_GIFS_EVENT_TYPE, { gifs: [savedGif("ccc")] });
        expect(vm.getSnapshot().gifs.map((gif) => gif.id)).toEqual(["saved:mxc://example.org/ccc"]);

        // A search replaces the user's GIFs with GIPHY's, which have no menu
        vm.search("cat");
        vm.submitSearch();
        await vi.waitFor(() => expect(shown()).toEqual(["cat-1 GIF", "cat-2 GIF"]));
        expect(vm.getSnapshot().showsSavedGifs).toBe(false);
        vm.removeSavedGif(vm.getSnapshot().gifs[0].id);
        expect(test.client.setAccountData).toHaveBeenCalledTimes(1);
    });

    it("says in a toast when one of the user's GIFs couldn't be removed", async () => {
        setAccountData(test, SAVED_GIFS_EVENT_TYPE, { gifs: [savedGif("a")] });
        vi.mocked(test.client.setAccountData).mockRejectedValue(new Error("Network error"));
        createVm();

        vm.removeSavedGif(vm.getSnapshot().gifs[0].id);

        await vi.waitFor(() => expect(toasts()).toEqual(["Couldn't remove the GIF"]));
        expect(vm.getSnapshot().gifs).toHaveLength(1);
    });

    it("tells apart GIFs another app listed twice", () => {
        setAccountData(test, SAVED_GIFS_EVENT_TYPE, { gifs: [savedGif("a"), savedGif("a")] });
        createVm();

        expect(vm.getSnapshot().gifs.map((gif) => gif.id)).toEqual([
            "saved:mxc://example.org/a",
            "saved:mxc://example.org/a#1",
        ]);
    });

    it("says in a toast when a GIF couldn't be sent", async () => {
        vi.mocked(sendGif).mockRejectedValueOnce(new GifDownloadError("failed"));
        createVm();
        await vi.waitFor(() => expect(vm.getSnapshot().status).toBe("ready"));

        vm.send("0-dance");

        await vi.waitFor(() => expect(toasts()).toEqual(["Couldn't send the GIF."]));
    });

    it("says once per account that GIPHY sees the searches", () => {
        const setValue = vi.spyOn(SettingsStore, "setValue").mockResolvedValue();
        createVm();
        expect(vm.getSnapshot().showPrivacyNotice).toBe(true);

        vm.dismissPrivacyNotice();

        expect(vm.getSnapshot().showPrivacyNotice).toBe(false);
        expect(setValue).toHaveBeenCalledWith("Gifs.privacyNoticeDismissed", null, SettingLevel.ACCOUNT, true);
    });

    it("plays GIFs as Autoplay GIFs and the system's reduced motion say, following their changes", async () => {
        const getValue = SettingsStore.getValue.bind(SettingsStore);
        let autoplay = true;
        vi.spyOn(SettingsStore, "getValue").mockImplementation((name, ...rest) =>
            name === "autoplayGifs" ? autoplay : getValue(name, ...rest),
        );
        let reducedMotion = false;
        let onMotionChange: (() => void) | undefined;
        vi.spyOn(window, "matchMedia").mockImplementation(
            (query) =>
                ({
                    matches: reducedMotion && query.includes("reduce"),
                    addEventListener: (_type: string, listener: () => void) => {
                        onMotionChange = listener;
                    },
                    removeEventListener: vi.fn(),
                }) as unknown as MediaQueryList,
        );

        expect(createVm().getSnapshot().animation).toBe("loop");
        autoplay = false;
        await SettingsStore.setValue("autoplayGifs", null, SettingLevel.DEVICE, false);
        expect(vm.getSnapshot().animation).toBe("hover");
        reducedMotion = true;
        onMotionChange?.();
        expect(vm.getSnapshot().animation).toBe("still");
        await SettingsStore.setValue("autoplayGifs", null, SettingLevel.DEVICE, null);
    });
});
