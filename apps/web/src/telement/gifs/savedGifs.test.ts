/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";

import { accountDataClient } from "../../test/telement/accountDataClient";
import {
    addSavedGif,
    addSavedGifs,
    findSavedGif,
    getSavedGifs,
    MAX_SAVED_GIFS,
    removeSavedGif,
    SAVED_GIFS_EVENT_TYPE,
    type SavedGif,
    savedGifSources,
} from "./savedGifs";

const gif = (name: string, size = [...name].reduce((sum, char) => sum * 31 + char.charCodeAt(0), 7)): SavedGif => ({
    url: `mxc://example.org/${name}`,
    body: "GIF",
    info: { mimetype: "image/gif", size, w: 480, h: 270 },
});
const names = (gifs: SavedGif[]): string[] => gifs.map(({ url }) => url.slice("mxc://example.org/".length));

describe("the user's GIFs", () => {
    let client: MatrixClient;
    let setContent: (type: string, content: object) => void;

    beforeEach(() => {
        ({ client, setContent } = accountDataClient());
    });

    it("reads the list from account data, skipping entries that aren't homeserver copies", () => {
        setContent(SAVED_GIFS_EVENT_TYPE, {
            gifs: [gif("a"), { url: "https://media.giphy.com/media/b/giphy.gif" }, "c", { url: "mxc://x/d" }],
        });

        expect(getSavedGifs(client)).toEqual([gif("a"), { url: "mxc://x/d", body: "", info: {} }]);
    });

    it("puts each added GIF first, in place of its copy, keeping the list's other keys", async () => {
        setContent(SAVED_GIFS_EVENT_TYPE, { "gifs": [gif("a"), gif("b")], "dev.hloth.other": 1 });

        await addSavedGif(client, gif("c"));
        await addSavedGif(client, gif("b"));

        expect(names(getSavedGifs(client))).toEqual(["b", "c", "a"]);
        expect(client.setAccountData).toHaveBeenLastCalledWith(SAVED_GIFS_EVENT_TYPE, {
            "gifs": [gif("b"), gif("c"), gif("a")],
            "dev.hloth.other": 1,
        });
    });

    it("counts the same file uploaded again as the same GIF, by its type, size and dimensions", async () => {
        setContent(SAVED_GIFS_EVENT_TYPE, { gifs: [gif("a", 5000), gif("b", 6000)] });

        await addSavedGif(client, { ...gif("again", 5000) });

        expect(names(getSavedGifs(client))).toEqual(["again", "b"]);
        expect(findSavedGif(client, { info: { mimetype: "image/gif", size: 6000, w: 480, h: 270 } })).toEqual(
            gif("b", 6000),
        );
        expect(findSavedGif(client, { info: { mimetype: "image/gif", size: 6000, w: 480, h: 271 } })).toBeUndefined();
        expect(findSavedGif(client, { info: { mimetype: "image/gif", size: 6000 } })).toBeUndefined();
        expect(findSavedGif(client, { url: "mxc://example.org/b" })).toEqual(gif("b", 6000));
    });

    it(`keeps the ${MAX_SAVED_GIFS} newest, telling which one made room`, async () => {
        const full = Array.from({ length: MAX_SAVED_GIFS }, (_, index) => gif(`g${index}`, index + 1));
        setContent(SAVED_GIFS_EVENT_TYPE, { gifs: full });

        const replaced = await addSavedGif(client, gif("new", 1000));

        const kept = getSavedGifs(client);
        expect(kept).toHaveLength(MAX_SAVED_GIFS);
        expect(names(kept)[0]).toBe("new");
        expect(replaced).toEqual(full[MAX_SAVED_GIFS - 1]);
        expect(await addSavedGif(client, gif("g0", 1))).toBeUndefined();
    });

    it("removes every copy of a GIF", async () => {
        setContent(SAVED_GIFS_EVENT_TYPE, { gifs: [gif("a", 5000), gif("b", 6000)] });

        await removeSavedGif(client, { url: "mxc://example.org/encrypted", info: gif("a", 5000).info });

        expect(names(getSavedGifs(client))).toEqual(["b"]);
    });

    it("keeps as many GIFs as Telegram does with Premium", () => {
        expect(MAX_SAVED_GIFS).toBe(200);
    });

    it("adds imported GIFs first, in their order and in one write, keeping where each came from", async () => {
        setContent(SAVED_GIFS_EVENT_TYPE, { gifs: [gif("a"), gif("b")] });
        const imported = [{ ...gif("x"), source: "sha256:1" }, { ...gif("y"), source: "sha256:2" }, gif("a")];

        await addSavedGifs(client, imported);

        expect(client.setAccountData).toHaveBeenCalledTimes(1);
        expect(names(getSavedGifs(client))).toEqual(["x", "y", "a", "b"]);
        expect(getSavedGifs(client)[0].source).toBe("sha256:1");
        expect(savedGifSources(client)).toEqual(new Set(["sha256:1", "sha256:2"]));
    });

    it("adds nothing without a write, and keeps the newest when imports fill the list", async () => {
        setContent(SAVED_GIFS_EVENT_TYPE, { gifs: [gif("old")] });
        await addSavedGifs(client, []);
        expect(client.setAccountData).not.toHaveBeenCalled();

        const many = Array.from({ length: MAX_SAVED_GIFS }, (_, index) => gif(`n${index}`, index + 1));
        await addSavedGifs(client, many);
        expect(names(getSavedGifs(client))).toEqual(names(many));
    });

    it("keeps every GIF saved in a row while the writes wait for their sync", async () => {
        // Each write resolves only once it is let through, as the client resolves it once it syncs back
        const held: Array<() => void> = [];
        vi.mocked(client.setAccountData).mockImplementation(async (type, content) => {
            await new Promise<void>((resolve) => held.push(resolve));
            setContent(type, content);
            return {};
        });

        const saved = Promise.all([addSavedGif(client, gif("a")), addSavedGif(client, gif("b"))]);
        await vi.waitFor(() => expect(held).toHaveLength(1));
        held[0]();
        await vi.waitFor(() => expect(held).toHaveLength(2));
        held[1]();
        await saved;

        expect(names(getSavedGifs(client))).toEqual(["b", "a"]);
    });
});
