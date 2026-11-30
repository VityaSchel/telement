/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { logger } from "matrix-js-sdk/src/logger";

import { GiphyError } from "./GiphyError";
import { GIPHY_FIELDS, type GiphyGif, type GiphyResponse, parseGiphyResponse } from "./parseGiphyResponse";

const API_URL = "https://api.giphy.com/v1/gifs/";

/** Up to R, as decided; sent every time, so that a default GIPHY sets for the key can't widen it. */
const RATING = "r";

/** Results a page: the most a beta key may ask for, so that a screen of results costs fewer of its 100 calls an hour. */
const PAGE_SIZE = 50;

/** The highest offset GIPHY takes for each endpoint. */
const MAX_OFFSET = { trending: 499, search: 4999 } as const;

type GiphyEndpoint = keyof typeof MAX_OFFSET;

/** GIPHY's languages for `lang`, by the language part of the app's language tag (Chinese is handled apart). */
const GIPHY_LANGUAGES = new Set(
    "en es pt id fr ar tr th vi de it ja ru ko pl nl ro hu sv cs hi bn da fa tl fi he ms no uk".split(" "),
);

/** Older or other codes of GIPHY's languages. */
const LANGUAGE_ALIASES: Record<string, string> = { nb: "no", nn: "no", fil: "tl", iw: "he", in: "id" };

/** How long a 429 stops requests the first time; each 429 right after a cooldown doubles it, up to the maximum. */
const COOLDOWN_MS = 60_000;
const MAX_COOLDOWN_MS = 15 * 60_000;

/**
 * A request that fails without an answer, as a 429 without CORS headers does in a browser, counts as a 429 when this
 * many requests were made in the window before it.
 */
const BURST_REQUESTS = 5;
const BURST_WINDOW_MS = 60_000;

/** How long first pages are kept in memory: as long as GIPHY's own fetch library keeps responses. */
const CACHE_TTL_MS = 60_000;

/** A page of GIFs. */
export interface GiphyPage {
    /** The GIFs in GIPHY's order. GIPHY's terms forbid reordering or filtering them. */
    readonly gifs: readonly GiphyGif[];
    /** The offset of the next page, or null when there is none or GIPHY won't page further. */
    readonly nextOffset: number | null;
}

/** Which page of results to ask for, and how to stop asking. */
export interface GiphyRequestOptions {
    /** Where the page starts in the results: 0, or the `nextOffset` of the page before. */
    offset?: number;
    signal?: AbortSignal;
}

/** How a client asks GIPHY. */
export interface GiphyClientOptions {
    /** The app's language tag, such as "en-GB", so that searches understand it when GIPHY has the language. */
    language?: string;
    /** The state shared with other clients; the app's by default. */
    session?: GiphySession;
}

/**
 * What every GIPHY client in the app shares until it reloads: the rate limit's cooldown, a key GIPHY rejected, and the
 * first pages of Trending and of the last search for a minute, as the drawer's view model is made anew each time it
 * opens. Nothing is stored anywhere else: GIPHY's terms forbid caching its responses.
 */
export class GiphySession {
    private cooldownUntil = 0;
    private cooldownMs = 0;
    private requestTimes: number[] = [];
    private keyRejected = false;
    private readonly firstPages = new Map<GiphyEndpoint, { request: string; page: GiphyPage; expiresAt: number }>();

    /** Whether GIPHY rejected the key, after which no request is made. */
    public isKeyRejected(): boolean {
        return this.keyRejected;
    }

    /** Stops all requests after GIPHY rejected the key. */
    public rejectKey(): void {
        this.keyRejected = true;
    }

    /** Whether requests wait for a cooldown after a 429. */
    public isCoolingDown(): boolean {
        return Date.now() < this.cooldownUntil;
    }

    /** Notes a request being made, and says whether it ends a burst of them. */
    public addRequest(): boolean {
        const now = Date.now();
        this.requestTimes = [...this.requestTimes.filter((time) => now - time < BURST_WINDOW_MS), now];
        return this.requestTimes.length >= BURST_REQUESTS;
    }

    /**
     * Starts a cooldown after a 429. A 429 within a cooldown is one of the requests made before it began, so only one
     * after it doubles the next cooldown.
     */
    public rateLimited(): void {
        if (this.isCoolingDown()) return;
        this.cooldownMs = this.cooldownMs ? Math.min(this.cooldownMs * 2, MAX_COOLDOWN_MS) : COOLDOWN_MS;
        this.cooldownUntil = Date.now() + this.cooldownMs;
    }

    /** Ends the backoff after GIPHY answered. */
    public succeeded(): void {
        this.cooldownMs = 0;
    }

    /** The first page kept for a request, which names the endpoint's parameters, if it is still fresh. */
    public getFirstPage(endpoint: GiphyEndpoint, request: string): GiphyPage | undefined {
        const kept = this.firstPages.get(endpoint);
        return kept?.request === request && Date.now() < kept.expiresAt ? kept.page : undefined;
    }

    /** Keeps a first page for a minute, in place of the endpoint's last one: Trending's, and the last search's. */
    public keepFirstPage(endpoint: GiphyEndpoint, request: string, page: GiphyPage): void {
        this.firstPages.set(endpoint, { request, page, expiresAt: Date.now() + CACHE_TTL_MS });
    }
}

const appSession = new GiphySession();

/** GIPHY's code for the app's language, if GIPHY has the language. */
function giphyLanguage(languageTag: string): string | undefined {
    const [language, region] = languageTag.toLowerCase().split(/[-_]/);
    if (language === "zh") return ["hant", "tw", "hk", "mo"].includes(region) ? "zh-TW" : "zh-CN";
    const code = LANGUAGE_ALIASES[language] ?? language;
    return GIPHY_LANGUAGES.has(code) ? code : undefined;
}

/**
 * Searches GIPHY's GIFs, and lists its trending ones, rated up to R. Requests are made from the client, as GIPHY
 * requires, as simple requests (no custom headers, so there is no CORS preflight, which GIPHY answers with an error)
 * without cookies or a referrer. No analytics are sent: Telement sends no pingbacks.
 */
export class GiphyClient {
    private readonly language?: string;
    private readonly session: GiphySession;

    public constructor(
        private readonly apiKey: string,
        { language, session = appSession }: GiphyClientOptions = {},
    ) {
        this.language = language === undefined ? undefined : giphyLanguage(language);
        this.session = session;
    }

    /** A page of the GIFs trending on GIPHY. */
    public trending({ offset = 0, signal }: GiphyRequestOptions = {}): Promise<GiphyPage> {
        return this.request("trending", {}, offset, signal);
    }

    /** A page of GIPHY's results for what the user typed, sent as it is, as GIPHY asks. */
    public search(query: string, { offset = 0, signal }: GiphyRequestOptions = {}): Promise<GiphyPage> {
        return this.request("search", { q: query, ...(this.language && { lang: this.language }) }, offset, signal);
    }

    private async request(
        endpoint: GiphyEndpoint,
        parameters: Record<string, string>,
        offset: number,
        signal?: AbortSignal,
    ): Promise<GiphyPage> {
        const request = JSON.stringify(parameters);
        const kept = offset === 0 ? this.session.getFirstPage(endpoint, request) : undefined;
        if (kept) return kept;

        if (this.session.isKeyRejected()) throw new GiphyError("badKey");
        if (this.session.isCoolingDown()) throw new GiphyError("rateLimited");

        const url = new URL(endpoint, API_URL);
        url.search = new URLSearchParams({
            api_key: this.apiKey,
            ...parameters,
            limit: String(PAGE_SIZE),
            offset: String(offset),
            rating: RATING,
            fields: GIPHY_FIELDS,
        }).toString();

        const response = await this.fetchResponse(url.toString(), signal);
        this.session.succeeded();
        const count = response.count ?? response.gifs.length;
        const next = (response.offset ?? offset) + count;
        const hasNext = count > 0 && next < (response.totalCount ?? 0) && next <= MAX_OFFSET[endpoint];
        const page: GiphyPage = { gifs: response.gifs, nextOffset: hasNext ? next : null };
        if (offset === 0) this.session.keepFirstPage(endpoint, request, page);
        return page;
    }

    private async fetchResponse(url: string, signal?: AbortSignal): Promise<GiphyResponse> {
        const isBurst = this.session.addRequest();
        let response: Response;
        try {
            response = await fetch(url, {
                credentials: "omit",
                cache: "no-store",
                referrerPolicy: "no-referrer",
                signal,
            });
        } catch (e) {
            if (signal?.aborted) throw e;
            throw this.failedRequestError(e, isBurst);
        }

        if (!response.ok) throw this.statusError(response.status);
        let json: unknown;
        try {
            json = await response.json();
        } catch (e) {
            if (signal?.aborted) throw e;
            throw new GiphyError("unavailable", response.status, { cause: e });
        }

        const parsed = parseGiphyResponse(json);
        // GIPHY's error responses also say their status in the body
        const status = parsed.status ?? response.status;
        if (status < 200 || status >= 300) throw this.statusError(status);
        // GIPHY answers 200 with an empty response ID when its own systems fail
        if (parsed.responseId === "") throw new GiphyError("unavailable", status);
        return parsed;
    }

    private statusError(status: number): GiphyError {
        if (status === 429) {
            this.session.rateLimited();
            return new GiphyError("rateLimited", status);
        }
        if (status === 401 || status === 403) {
            // The URL holds the key, so only the status is logged
            logger.warn(`GIPHY rejected the API key (${status}); GIF search is off until the app reloads`);
            this.session.rejectKey();
            return new GiphyError("badKey", status);
        }
        return new GiphyError("unavailable", status);
    }

    private failedRequestError(cause: unknown, isBurst: boolean): GiphyError {
        if (!navigator.onLine) return new GiphyError("offline", undefined, { cause });
        // A 429 may come without CORS headers, so the browser fails the request instead of showing the answer
        if (isBurst) {
            this.session.rateLimited();
            return new GiphyError("rateLimited", undefined, { cause });
        }
        return new GiphyError("unavailable", undefined, { cause });
    }
}
