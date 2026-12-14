/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GiphyClient, type GiphyPage, GiphySession } from "./GiphyClient";
import { GiphyError, type GiphyErrorReason } from "./GiphyError";
import { GIPHY_FIELDS } from "./parseGiphyResponse";

const KEY = "test-key";

function gifJson(id: string): object {
    return {
        id,
        title: `GIF ${id}`,
        images: {
            fixed_height: {
                url: `https://media1.giphy.com/media/${id}/200.gif?cid=1&ct=g`,
                width: "356",
                height: "200",
            },
        },
    };
}

function answer(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function page({ count = 50, offset = 0, total = 1000, responseId = "made-up" } = {}): Response {
    return answer({
        data: Array.from({ length: Math.min(count, 2) }, (_, i) => gifJson(`gif${offset + i}`)),
        pagination: { total_count: String(total), count: String(count), offset: String(offset) },
        meta: { status: 200, msg: "OK", response_id: responseId },
    });
}

describe("GiphyClient", () => {
    const fetchMock = vi.fn<typeof fetch>();
    let session: GiphySession;
    let client: GiphyClient;

    const requestedUrl = (call = 0): URL => new URL(fetchMock.mock.calls[call][0] as string);
    const failure = (promise: Promise<unknown>): Promise<GiphyError> =>
        promise.then(
            () => expect.unreachable("the request succeeded"),
            (e) => {
                expect(e).toBeInstanceOf(GiphyError);
                return e as GiphyError;
            },
        );

    beforeEach(() => {
        vi.stubGlobal("fetch", fetchMock);
        fetchMock.mockImplementation(async () => page());
        session = new GiphySession();
        client = new GiphyClient(KEY, { language: "en-GB", session });
    });

    afterEach(() => {
        fetchMock.mockReset();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    describe("requests", () => {
        it("ask for Trending rated up to R, 50 at a time, with only the fields Telement reads", async () => {
            await client.trending();

            const url = requestedUrl();
            expect(url.origin + url.pathname).toBe("https://api.giphy.com/v1/gifs/trending");
            expect(Object.fromEntries(url.searchParams)).toEqual({
                api_key: KEY,
                limit: "50",
                offset: "0",
                rating: "r",
                fields: GIPHY_FIELDS,
            });
        });

        it("search for what was typed, as it was typed, in GIPHY's code for the app's language", async () => {
            await client.search(" Happy  cat ", { offset: 100 });

            const url = requestedUrl();
            expect(url.origin + url.pathname).toBe("https://api.giphy.com/v1/gifs/search");
            expect(Object.fromEntries(url.searchParams)).toEqual({
                api_key: KEY,
                q: " Happy  cat ",
                lang: "en",
                limit: "50",
                offset: "100",
                rating: "r",
                fields: GIPHY_FIELDS,
            });
        });

        it.each([
            ["zh-hans", "zh-CN"],
            ["zh-Hant", "zh-TW"],
            ["zh_TW", "zh-TW"],
            ["nb-NO", "no"],
            ["pt-BR", "pt"],
            ["uk", "uk"],
            ["eo", null],
        ])(
            "search in the app's language %s with lang=%s, leaving out a language GIPHY doesn't have",
            async (tag, lang) => {
                await new GiphyClient(KEY, { language: tag, session }).search("cat");
                expect(requestedUrl().searchParams.get("lang")).toBe(lang);
            },
        );

        it("are simple GETs, without custom headers (whose CORS preflight GIPHY fails), cookies, referrer or cache", async () => {
            await client.trending();

            const init = fetchMock.mock.calls[0][1];
            expect(init).toEqual({
                credentials: "omit",
                cache: "no-store",
                referrerPolicy: "no-referrer",
                signal: undefined,
            });
            expect(init).not.toHaveProperty("headers");
            expect(init).not.toHaveProperty("method");
        });

        it("reject with the abort reason when aborted, and don't count as failures", async () => {
            fetchMock.mockImplementation(
                (_, init) =>
                    new Promise((_resolve, reject) =>
                        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)),
                    ),
            );
            const controller = new AbortController();
            const request = client.search("cat", { signal: controller.signal });
            controller.abort();

            await expect(request).rejects.toMatchObject({ name: "AbortError" });
            fetchMock.mockImplementation(async () => page());
            await expect(client.search("dog")).resolves.toBeDefined();
        });
    });

    describe("pages", () => {
        it("hold the GIFs in GIPHY's order, and the offset of the next page", async () => {
            fetchMock.mockResolvedValueOnce(page({ offset: 50, count: 50, total: 1000 }));

            const result = await client.search("cat", { offset: 50 });
            expect(result.gifs.map((gif) => gif.id)).toEqual(["gif50", "gif51"]);
            expect(result.gifs[0].preview).toEqual({
                url: "https://media1.giphy.com/media/gif50/200.gif?cid=1&ct=g",
                width: 356,
                height: 200,
            });
            expect(result.nextOffset).toBe(100);
        });

        it.each<[string, () => Promise<GiphyPage>, Parameters<typeof page>[0], number | null]>([
            ["the end of the results", () => client.search("cat", { offset: 950 }), { offset: 950, total: 1000 }, null],
            ["an empty page", () => client.search("cat", { offset: 50 }), { offset: 50, count: 0, total: 1000 }, null],
            ["Trending's highest offset", () => client.trending({ offset: 450 }), { offset: 450 }, null],
            ["below Trending's highest offset", () => client.trending({ offset: 400 }), { offset: 400 }, 450],
            [
                "Search's highest offset",
                () => client.search("cat", { offset: 4950 }),
                { offset: 4950, total: 9999 },
                null,
            ],
            [
                "below Search's highest offset",
                () => client.search("cat", { offset: 4900 }),
                { offset: 4900, total: 9999 },
                4950,
            ],
        ])("end at %s", async (_, request, pageOptions, nextOffset) => {
            fetchMock.mockResolvedValueOnce(page(pageOptions));
            expect((await request()).nextOffset).toBe(nextOffset);
        });
    });

    describe("errors", () => {
        it.each<[number, GiphyErrorReason]>([
            [401, "badKey"],
            [403, "badKey"],
            [429, "rateLimited"],
            [400, "unavailable"],
            [404, "unavailable"],
            [414, "unavailable"],
            [500, "unavailable"],
            [503, "unavailable"],
        ])("tell a %i apart as %s", async (status, reason) => {
            fetchMock.mockResolvedValueOnce(
                answer({ data: [], meta: { status, msg: "Error", response_id: "" } }, status),
            );
            expect(await failure(client.search("cat"))).toMatchObject({ reason, status });
        });

        it("take an error's status from the body when GIPHY answers it with a 200", async () => {
            fetchMock.mockResolvedValueOnce(answer({ data: [], meta: { status: 403, msg: "Forbidden" } }));
            expect(await failure(client.trending())).toMatchObject({ reason: "badKey", status: 403 });
        });

        it("treat GIPHY's stand-in response for an outage, a 200 with an empty response ID, as unavailable", async () => {
            fetchMock.mockResolvedValueOnce(page({ responseId: "" }));
            expect(await failure(client.trending())).toMatchObject({ reason: "unavailable", status: 200 });
        });

        it("treat an answer that isn't JSON as unavailable", async () => {
            fetchMock.mockResolvedValueOnce(
                new Response("<html></html>", { headers: { "Content-Type": "text/html" } }),
            );
            expect(await failure(client.trending())).toMatchObject({ reason: "unavailable" });
        });

        it("stop every request once GIPHY has rejected the key", async () => {
            fetchMock.mockResolvedValueOnce(
                answer({ meta: { status: 401, msg: "Unauthorized", response_id: "" } }, 401),
            );
            await failure(client.trending());

            const otherClient = new GiphyClient(KEY, { session });
            expect(await failure(otherClient.search("cat"))).toMatchObject({ reason: "badKey" });
            expect(fetchMock).toHaveBeenCalledTimes(1);
        });

        it("are offline when a request fails while the device is offline", async () => {
            vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
            fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
            const error = await failure(client.trending());
            expect(error.reason).toBe("offline");
            expect(error.cause).toBeInstanceOf(TypeError);
        });

        it("are unavailable when a request fails while online", async () => {
            vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
            fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
            expect(await failure(client.trending())).toMatchObject({ reason: "unavailable" });
        });

        it("count a request failing after a burst as rate limited, as a 429 may come without CORS headers", async () => {
            vi.useFakeTimers();
            vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
            for (const offset of [50, 100, 150, 200]) await client.search("cat", { offset });
            fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));

            expect(await failure(client.search("cat", { offset: 250 }))).toMatchObject({ reason: "rateLimited" });
            expect(await failure(client.search("cat", { offset: 250 }))).toMatchObject({ reason: "rateLimited" });
            expect(fetchMock).toHaveBeenCalledTimes(5);
        });

        it("don't count requests made over a minute before as a burst", async () => {
            vi.useFakeTimers();
            vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
            for (const offset of [50, 100, 150, 200]) await client.search("cat", { offset });
            vi.advanceTimersByTime(60_000);
            fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));

            expect(await failure(client.search("cat", { offset: 250 }))).toMatchObject({ reason: "unavailable" });
        });
    });

    describe("after a 429", () => {
        const rateLimit = (): Response => answer({ meta: { status: 429, msg: "Too Many Requests" } }, 429);

        beforeEach(() => {
            vi.useFakeTimers();
        });

        /** Waits for the cooldown, checking that requests are refused without asking GIPHY until it ends. */
        async function waitForCooldown(ms: number): Promise<void> {
            const calls = fetchMock.mock.calls.length;
            vi.advanceTimersByTime(ms - 1);
            expect(await failure(client.search("cat", { offset: 50 }))).toMatchObject({ reason: "rateLimited" });
            expect(fetchMock).toHaveBeenCalledTimes(calls);
            vi.advanceTimersByTime(1);
        }

        it("refuse requests for a minute, then for twice as long after each 429, up to 15 minutes", async () => {
            fetchMock.mockImplementation(async () => rateLimit());
            await failure(client.trending());

            for (const minutes of [1, 2, 4, 8, 15, 15]) {
                await waitForCooldown(minutes * 60_000);
                expect(await failure(client.trending())).toMatchObject({ reason: "rateLimited", status: 429 });
            }
            expect(fetchMock).toHaveBeenCalledTimes(7);
        });

        it("wait a minute again after GIPHY answers", async () => {
            fetchMock.mockResolvedValueOnce(rateLimit()).mockResolvedValueOnce(rateLimit());
            await failure(client.trending());
            await waitForCooldown(60_000);
            await failure(client.trending());
            await waitForCooldown(120_000);
            await client.trending();

            fetchMock.mockResolvedValueOnce(rateLimit());
            await failure(client.search("cat"));
            await waitForCooldown(60_000);
            expect(fetchMock).toHaveBeenCalledTimes(4);
        });

        it("wait once for the 429s of requests made before the first came", async () => {
            fetchMock.mockImplementation(async () => rateLimit());
            await Promise.all([
                failure(client.trending()),
                failure(client.search("cat")),
                failure(client.search("dog")),
            ]);
            await waitForCooldown(60_000);
            expect(await failure(client.trending())).toMatchObject({ reason: "rateLimited", status: 429 });
            await waitForCooldown(120_000);
            expect(fetchMock).toHaveBeenCalledTimes(4);
        });

        it("refuse the requests of every client of the session", async () => {
            fetchMock.mockResolvedValueOnce(rateLimit());
            await failure(client.trending());

            const otherClient = new GiphyClient(KEY, { session });
            expect(await failure(otherClient.search("dog"))).toMatchObject({ reason: "rateLimited" });
            expect(fetchMock).toHaveBeenCalledTimes(1);
            const otherSession = new GiphyClient(KEY, { session: new GiphySession() });
            await expect(otherSession.search("dog")).resolves.toBeDefined();
        });
    });

    describe("first pages", () => {
        beforeEach(() => {
            vi.useFakeTimers();
        });

        it("of Trending are kept for a minute, across clients of the session", async () => {
            const first = await client.trending();
            vi.advanceTimersByTime(59_999);
            expect(await new GiphyClient(KEY, { session }).trending()).toBe(first);
            expect(fetchMock).toHaveBeenCalledTimes(1);

            vi.advanceTimersByTime(1);
            expect(await client.trending()).not.toBe(first);
            expect(fetchMock).toHaveBeenCalledTimes(2);
        });

        it("of the last search only are kept, in its language", async () => {
            await client.search("cat");
            await client.search("cat");
            expect(fetchMock).toHaveBeenCalledTimes(1);

            await new GiphyClient(KEY, { language: "de", session }).search("cat");
            await client.search("dog");
            await client.search("cat");
            expect(fetchMock).toHaveBeenCalledTimes(4);
            await client.search("cat");
            expect(fetchMock).toHaveBeenCalledTimes(4);
        });

        it("are kept apart from Trending's, and are the only pages kept", async () => {
            await client.trending();
            await client.search("cat");
            await client.trending();
            expect(fetchMock).toHaveBeenCalledTimes(2);
            await client.search("cat", { offset: 50 });
            await client.search("cat", { offset: 50 });
            expect(fetchMock).toHaveBeenCalledTimes(4);
        });

        it("are shown during a cooldown, which only GIPHY's answers need to wait for", async () => {
            const trending = await client.trending();
            fetchMock.mockResolvedValueOnce(answer({ meta: { status: 429 } }, 429));
            await failure(client.search("cat"));

            expect(await client.trending()).toBe(trending);
        });

        it("aren't kept when GIPHY fails", async () => {
            fetchMock.mockResolvedValueOnce(page({ responseId: "" }));
            await failure(client.trending());
            await client.trending();
            await client.trending();
            expect(fetchMock).toHaveBeenCalledTimes(2);
        });
    });
});
