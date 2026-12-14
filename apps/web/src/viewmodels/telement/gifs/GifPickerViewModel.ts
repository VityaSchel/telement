/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    BaseViewModel,
    type GifPickerGif,
    type GifPickerStatus,
    type GifPickerTab,
    type GifPickerViewModel as GifPickerViewModelInterface,
    type GifPickerViewSnapshot,
} from "@element-hq/web-shared-components";
import { ClientEvent, type MatrixClient, type MatrixEvent, type Room } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";

import { _t, getCurrentLanguage } from "../../../languageHandler";
import SettingsStore from "../../../settings/SettingsStore";
import { SettingLevel } from "../../../settings/SettingLevel";
import { type TimelineRenderingType } from "../../../contexts/RoomContext";
import { mediaFromMxc } from "../../../customisations/Media";
import { getSavedGifs, SAVED_GIFS_EVENT_TYPE, type SavedGif } from "../../../telement/gifs/savedGifs";
import { GiphyClient, type GiphyPage } from "../../../telement/gifs/GiphyClient";
import { GiphyError, type GiphyErrorReason } from "../../../telement/gifs/GiphyError";
import { type GiphyGif, type GiphyImage } from "../../../telement/gifs/parseGiphyResponse";
import { sendGif, sendSavedGif } from "../../../telement/gifs/sendGif";
import { animationMode, watchAnimationMode } from "../../../telement/media/animationMode";
import { unsaveGif } from "../../../telement/gifs/toggleSavedGif";
import { showShortToast } from "../../../telement/toast/showShortToast";
import { getComposerReply } from "../../../telement/composer/composerReplies";

export interface GifPickerViewModelProps {
    client: MatrixClient;
    /** The room the composer writes in, where GIFs go. */
    room: Room;
    /** The thread the composer writes in, if any. */
    threadId?: string | null;
    /** The message to reply to; without it, the composer's reply at the time a GIF is sent. */
    replyToEvent?: MatrixEvent;
    /** Where the composer is, whose reply preview goes once a GIF is sent. */
    timelineRenderingType: TimelineRenderingType;
    /** The GIPHY key GIF search uses. */
    apiKey: string;
    /** Called once a GIF is sent; closes a drawer that isn't docked. */
    onFinished: () => void;
}

const SAVED = "saved";
const TRENDING = "trending";
const EMOJI_TAB_PREFIX = "emoji:";

/**
 * The strip's emoji, each searching GIPHY for an English word, as Telegram's server sends its own list: eight common
 * reactions, in the order of Telegram's strip.
 */
export const GIF_EMOJI_SEARCHES: ReadonlyArray<{ emoji: string; query: string }> = [
    { emoji: "😂", query: "laugh" },
    { emoji: "😍", query: "love" },
    { emoji: "👍", query: "thumbs up" },
    { emoji: "😭", query: "cry" },
    { emoji: "🥳", query: "party" },
    { emoji: "🔥", query: "fire" },
    { emoji: "🙏", query: "thank you" },
    { emoji: "😮", query: "wow" },
];

/**
 * How long typing must pause before a search goes to GIPHY: every Telement user shares the key's calls, 100 an hour on
 * a beta key, so it can't search on every keystroke as Telegram does.
 */
export const SEARCH_DELAY_MS = 450;

/** The grid's cells, 107 × 100, at twice their size for sharp screens. */
const CELL_WIDTH = 214;
const CELL_HEIGHT = 200;

/** The accessible name of a GIF without a description or title. */
const GIF_LABEL = "GIF";

/** A list of GIPHY's GIFs: Trending, or what a search or an emoji found, as far as it was loaded. */
interface GifList {
    gifs: GiphyGif[];
    nextOffset: number | null;
    /** The first page: loading, loaded, or why it failed. */
    status: "loading" | "ready" | GiphyErrorReason;
    /** The next page: not asked for, loading, or failed. */
    more: "idle" | "loading" | "failed";
    /** The request in flight, which a list that is left behind or the closed drawer aborts. */
    controller?: AbortController;
}

/** What a GIF in the grid sends. */
type GridGif = { giphy: GiphyGif } | { saved: SavedGif };

function searchKey(query: string): string {
    return `search:${query}`;
}

function errorReason(error: unknown): GiphyErrorReason {
    return error instanceof GiphyError ? error.reason : "unavailable";
}

/**
 * The renditions a cell shows: GIPHY's 200px-tall one, or for a GIF narrower than its cell the 200px-wide one, so that
 * the cropped GIF covers the cell sharply.
 */
function gridRenditions(gif: GiphyGif): { image: GiphyImage; still?: GiphyImage } {
    const { preview, still, images } = gif;
    const narrow = preview.width / preview.height < CELL_WIDTH / CELL_HEIGHT;
    if (narrow && images.fixed_width) return { image: images.fixed_width, still: images.fixed_width_still ?? still };
    return { image: preview, still };
}

/**
 * View model of the composer drawer's GIFs tab: the user's GIFs from account data, and GIPHY's lists, each loaded when
 * shown and kept while the tab is open.
 */
export class GifPickerViewModel
    extends BaseViewModel<GifPickerViewSnapshot, GifPickerViewModelProps>
    implements GifPickerViewModelInterface
{
    private readonly giphy: GiphyClient;
    private readonly lists = new Map<string, GifList>();
    private readonly gridGifs = new Map<string, GridGif>();
    private selectedTab: string;
    private query = "";
    private searchTimer?: number;
    /** The list whose first page loads; only one does at a time. */
    private loadingKey?: string;

    public constructor(props: GifPickerViewModelProps) {
        super(props, {
            tabs: [],
            selectedTab: TRENDING,
            query: "",
            gifs: [],
            status: "loading",
            more: "none",
            showsSavedGifs: false,
            showPrivacyNotice: false,
            animation: animationMode("autoplayGifs"),
        });
        this.giphy = new GiphyClient(props.apiKey, { language: getCurrentLanguage() });
        // As in Telegram, the tab opens on the user's GIFs when they have some
        this.selectedTab = getSavedGifs(props.client).length > 0 ? SAVED : TRENDING;
        this.loadShownList();
        this.update();

        props.client.on(ClientEvent.AccountData, this.onAccountData);
        this.disposables.track(() => props.client.off(ClientEvent.AccountData, this.onAccountData));
        this.disposables.track(
            watchAnimationMode("autoplayGifs", () => this.snapshot.merge({ animation: animationMode("autoplayGifs") })),
        );
        const noticeWatcher = SettingsStore.watchSetting("Gifs.privacyNoticeDismissed", null, () =>
            this.snapshot.merge({ showPrivacyNotice: !SettingsStore.getValue("Gifs.privacyNoticeDismissed") }),
        );
        this.disposables.track(() => SettingsStore.unwatchSetting(noticeWatcher));
        window.addEventListener("online", this.onOnline);
        this.disposables.track(() => {
            window.removeEventListener("online", this.onOnline);
            window.clearTimeout(this.searchTimer);
            for (const list of this.lists.values()) list.controller?.abort();
        });
    }

    private onAccountData = (event: MatrixEvent): void => {
        if (event.getType() === SAVED_GIFS_EVENT_TYPE) this.update();
    };

    /** Lists that failed while offline load again once the device is back online. */
    private onOnline = (): void => {
        for (const [key, list] of this.lists) {
            if (list.status === "offline") this.lists.delete(key);
        }
        this.loadShownList();
        this.update();
    };

    /** The list shown: what is searched for, else the selected tab's; null for the user's GIFs. */
    private shownKey(): string | null {
        const query = this.query.trim();
        if (query) return searchKey(query);
        if (this.selectedTab === SAVED) return null;
        if (this.selectedTab === TRENDING) return TRENDING;
        return searchKey(this.selectedTab.slice(EMOJI_TAB_PREFIX.length));
    }

    /** Loads a list's first page, dropping it first if it failed. */
    private reloadIfFailed(key: string): void {
        const status = this.lists.get(key)?.status;
        if (status !== "loading" && status !== "ready") this.lists.delete(key);
        this.loadFirstPage(key);
    }

    private loadShownList(): void {
        const key = this.shownKey();
        if (key !== null) this.loadFirstPage(key);
    }

    private request(key: string, offset: number, signal: AbortSignal): Promise<GiphyPage> {
        if (key === TRENDING) return this.giphy.trending({ offset, signal });
        return this.giphy.search(key.slice(searchKey("").length), { offset, signal });
    }

    /** Loads a list's first page unless it is loaded or loading, aborting another list's. */
    private loadFirstPage(key: string): void {
        if (this.lists.has(key)) return;
        if (this.loadingKey !== undefined && this.loadingKey !== key) {
            this.lists.get(this.loadingKey)?.controller?.abort();
            this.lists.delete(this.loadingKey);
        }

        const controller = new AbortController();
        const list: GifList = { gifs: [], nextOffset: null, status: "loading", more: "idle", controller };
        this.lists.set(key, list);
        this.loadingKey = key;
        this.request(key, 0, controller.signal).then(
            (page) => {
                list.gifs = [...page.gifs];
                list.nextOffset = page.nextOffset;
                list.status = "ready";
                this.firstPageDone(key, list);
            },
            (e) => {
                if (controller.signal.aborted) return;
                list.status = errorReason(e);
                if (list.status === "unavailable") logger.warn("GIPHY couldn't list GIFs", e);
                this.firstPageDone(key, list);
            },
        );
    }

    private firstPageDone(key: string, list: GifList): void {
        list.controller = undefined;
        if (this.loadingKey === key) this.loadingKey = undefined;
        if (this.lists.get(key) === list) this.update();
    }

    private update = (): void => {
        const { client } = this.props;
        const saved = getSavedGifs(client);
        if (this.selectedTab === SAVED && saved.length === 0) {
            this.selectedTab = TRENDING;
            this.loadShownList();
        }

        const tabs: GifPickerTab[] = [
            ...(saved.length > 0 ? [{ id: SAVED, kind: "saved" as const, label: _t("telement|gifs|saved") }] : []),
            { id: TRENDING, kind: "trending", label: _t("telement|gifs|trending") },
            ...GIF_EMOJI_SEARCHES.map(({ emoji, query }) => ({
                id: `${EMOJI_TAB_PREFIX}${query}`,
                kind: "emoji" as const,
                label: query,
                emoji,
            })),
        ];

        this.gridGifs.clear();
        const key = this.shownKey();
        let gifs: GifPickerGif[];
        let status: GifPickerStatus;
        let more: GifPickerViewSnapshot["more"] = "none";
        if (key === null) {
            gifs = this.savedItems(saved);
            status = "ready";
        } else {
            const list = this.lists.get(key);
            gifs =
                list?.status === "ready"
                    ? list.gifs.map((gif, index) => this.giphyItem(`${index}-${gif.id}`, gif))
                    : [];
            if (!list || list.status === "loading") status = "loading";
            else if (list.status !== "ready") status = list.status;
            else status = gifs.length > 0 ? "ready" : "noResults";
            if (list?.status === "ready" && list.nextOffset !== null) {
                more = list.more === "idle" ? "available" : list.more;
            }
        }

        this.snapshot.merge({
            tabs,
            selectedTab: this.selectedTab,
            query: this.query,
            gifs,
            status,
            more,
            showsSavedGifs: key === null,
            showPrivacyNotice: !SettingsStore.getValue("Gifs.privacyNoticeDismissed"),
        });
    };

    /**
     * The user's GIFs in the grid, each named by its URL rather than its place, so that a GIF's menu still acts on that
     * GIF after the list changed. A URL the list has twice, which only another app could have written, gets a number.
     */
    private savedItems(saved: SavedGif[]): GifPickerGif[] {
        const seen = new Map<string, number>();
        return saved.map((gif) => {
            const count = seen.get(gif.url) ?? 0;
            seen.set(gif.url, count + 1);
            return this.savedItem(count === 0 ? `saved:${gif.url}` : `saved:${gif.url}#${count}`, gif);
        });
    }

    private savedItem(id: string, gif: SavedGif): GifPickerGif {
        const { client } = this.props;
        const media = mediaFromMxc(gif.url, client);
        // A copy from an encrypted chat has no thumbnail of its own; the server's doesn't move
        const still = gif.info.thumbnail_url
            ? mediaFromMxc(gif.info.thumbnail_url, client).srcHttp
            : media.getThumbnailOfSourceHttp(CELL_WIDTH, CELL_HEIGHT, "crop");
        this.gridGifs.set(id, { saved: gif });
        return { id, src: media.srcHttp ?? "", stillSrc: still ?? undefined, label: gif.body || GIF_LABEL };
    }

    private giphyItem(id: string, gif: GiphyGif): GifPickerGif {
        const { image, still } = gridRenditions(gif);
        this.gridGifs.set(id, { giphy: gif });
        return { id, src: image.webp ?? image.url, stillSrc: still?.url, label: gif.altText || gif.title || GIF_LABEL };
    }

    public selectTab = (id: string): void => {
        if (!this.getSnapshot().tabs.some((tab) => tab.id === id)) return;
        window.clearTimeout(this.searchTimer);
        this.query = "";
        this.selectedTab = id;
        this.loadShownList();
        this.update();
    };

    public search = (query: string): void => {
        this.query = query;
        window.clearTimeout(this.searchTimer);
        const trimmed = query.trim();
        if (trimmed && !this.lists.has(searchKey(trimmed))) {
            this.searchTimer = window.setTimeout(() => this.loadShownList(), SEARCH_DELAY_MS);
        } else {
            this.loadShownList();
        }
        this.update();
    };

    public submitSearch = (): void => {
        window.clearTimeout(this.searchTimer);
        // Enter tries a search that failed again
        const key = this.shownKey();
        if (key !== null) this.reloadIfFailed(key);
        this.update();
    };

    public send = (gifId: string): void => {
        const gif = this.gridGifs.get(gifId);
        if (!gif) return;
        const { room, threadId, replyToEvent, timelineRenderingType } = this.props;
        const replyTo = replyToEvent ?? getComposerReply(room.roomId, threadId);
        const options = { threadId, replyTo, context: timelineRenderingType };
        const sending = "giphy" in gif ? sendGif(room, gif.giphy, options) : sendSavedGif(room, gif.saved, options);
        sending.catch((e) => {
            logger.error("Failed to send a GIF", e);
            showShortToast(_t("telement|gifs|send_failed"));
        });
        this.props.onFinished();
    };

    public removeSavedGif = (gifId: string): void => {
        const gif = this.gridGifs.get(gifId);
        if (!gif || !("saved" in gif)) return;
        void unsaveGif(this.props.client, gif.saved);
    };

    public loadMore = (): void => {
        const key = this.shownKey();
        const list = key === null ? undefined : this.lists.get(key);
        if (!key || list?.status !== "ready" || list.nextOffset === null || list.more === "loading") return;

        const controller = new AbortController();
        list.controller = controller;
        list.more = "loading";
        this.snapshot.merge({ more: "loading" });
        this.request(key, list.nextOffset, controller.signal).then(
            (page) => {
                list.gifs = [...list.gifs, ...page.gifs];
                list.nextOffset = page.nextOffset;
                list.more = "idle";
                list.controller = undefined;
                if (this.lists.get(key) === list) this.update();
            },
            (e) => {
                if (controller.signal.aborted) return;
                list.more = "failed";
                list.controller = undefined;
                if (this.lists.get(key) === list) this.update();
            },
        );
    };

    public retry = (): void => {
        const key = this.shownKey();
        const list = key === null ? undefined : this.lists.get(key);
        if (!key || !list) return;
        if (list.status === "ready") {
            if (list.more === "failed") {
                list.more = "idle";
                this.loadMore();
            }
            return;
        }
        if (list.status !== "loading") {
            this.reloadIfFailed(key);
            this.update();
        }
    };

    public dismissPrivacyNotice = (): void => {
        this.snapshot.merge({ showPrivacyNotice: false });
        SettingsStore.setValue("Gifs.privacyNoticeDismissed", null, SettingLevel.ACCOUNT, true).catch((e) =>
            logger.warn("Failed to remember the dismissed GIF privacy notice", e),
        );
    };
}
