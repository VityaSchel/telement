/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventType, MatrixError, type UploadOpts } from "matrix-js-sdk/src/matrix";

import { ImagePackRoomType } from "./imagePackRoom";
import { ImagePackStore } from "./ImagePackStore";
import {
    MAX_PACK_CONTENT_BYTES,
    MAX_STICKERS_PER_PACK,
    newPackContent,
    packContentSize,
    type NewSticker,
} from "./ImagePackWriter";
import { findImportedPacks, planStickerPackImport, uploadImportedSticker } from "./importStickerPack";
import { type ParsedStickerZip, parseStickerZip, type ZipSticker } from "./parseStickerZip";
import { prepareStickerImage, StickerImageError, StickerImageProblem } from "./prepareStickerImage";
import {
    makeRoom,
    ME,
    packEvent,
    setUpStickerTestClient,
    stateEvent,
    type StickerTestClient,
} from "./__mocks__/stickerTestClient";

vi.mock("./prepareStickerImage", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    prepareStickerImage: vi.fn(),
}));

const MINE = "!mine:example.org";
const IMPORTED_FROM = "dev.hloth.telement.imported_from";
const SOURCE = { [IMPORTED_FROM]: { source: "telegram", name: "Cats_by_x" } };

/** A still sticker whose file holds its tag, which the stub server makes its media ID. */
const sticker = (tag: string, emoji: string[] = ["🐱"]): ZipSticker => ({
    blob: new Blob([tag], { type: "image/webp" }),
    emoji,
    kind: "still",
    width: 512,
    height: 512,
});

const telegramSet = (fields: Partial<ParsedStickerZip> = {}): ParsedStickerZip => ({
    title: "Cats",
    name: "Cats_by_x",
    stickerType: "regular",
    icon: new Blob(["icon"], { type: "image/webp" }),
    stickers: [sticker("a", ["😺"]), sticker("b", ["👋", "🐱"])],
    skipped: { animated: 1, video: 2, invalid: 0 },
    ...fields,
});

const manyStickers = (count: number, emoji: string[] = ["🐱"]): ZipSticker[] =>
    Array.from({ length: count }, (_, index) => sticker(`s${index}`, emoji));

describe("planStickerPackImport", () => {
    let test: StickerTestClient;

    beforeEach(() => {
        test = setUpStickerTestClient();
    });

    afterEach(() => {
        ImagePackStore.of(test.client).destroy();
    });

    it("makes the set one pack to review, named after it, with its icon, stickers, source and what was left out", () => {
        const parsed = telegramSet();

        expect(planStickerPackImport(test.client, parsed)).toEqual([
            {
                name: "Cats",
                icon: parsed.icon,
                stickers: parsed.stickers,
                meta: SOURCE,
                skipped: { animated: 1, video: 2, invalid: 0 },
            },
        ]);
        expect(test.client.uploadContent).not.toHaveBeenCalled();
        expect(test.client.sendStateEvent).not.toHaveBeenCalled();
    });

    it("plans a zip the bot made", async () => {
        const fixture = fileURLToPath(import.meta.resolve("../../../test/unit-tests/stickers/Telement_fixture.zip"));
        const parsed = await parseStickerZip(new Blob([fs.readFileSync(fixture).slice()]));

        const [pack, ...rest] = planStickerPackImport(test.client, parsed);

        expect(rest).toEqual([]);
        expect(pack).toMatchObject({
            name: 'Telement <fixture> & "friends"',
            icon: expect.objectContaining({ size: 962 }),
            meta: { [IMPORTED_FROM]: { source: "telegram", name: "Telement_fixture" } },
            skipped: { animated: 1, video: 1, invalid: 0 },
        });
        expect(pack.stickers.map((s) => [s.blob.size, s.emoji])).toEqual([
            [4838, ["😀"]],
            [2004, ["👍"]],
        ]);
    });

    it("splits a set of more than 120 stickers in order, Title (1) first with the icon and what was left out", () => {
        const stickers = manyStickers(130);

        const packs = planStickerPackImport(test.client, telegramSet({ stickers }));

        expect(packs.map((pack) => [pack.name, pack.stickers.length, !!pack.icon, !!pack.skipped])).toEqual([
            ["Cats (1)", MAX_STICKERS_PER_PACK, true, true],
            ["Cats (2)", 10, false, false],
        ]);
        expect(packs.flatMap((pack) => pack.stickers)).toEqual(stickers);
        expect(packs.every((pack) => pack.meta[IMPORTED_FROM])).toBe(true);
    });

    it("has each pack of an update write over the user's pack in its place, and those past them created", () => {
        const replacing = [{ roomId: MINE, stateKey: "cats-1" }];

        const packs = planStickerPackImport(test.client, telegramSet({ stickers: manyStickers(130) }), replacing);

        expect(packs.map((pack) => [pack.name, pack.replaces])).toEqual([
            ["Cats (1)", { roomId: MINE, stateKey: "cats-1" }],
            ["Cats (2)", undefined],
        ]);
    });

    it("splits by the room the stickers will take once uploaded too, so that each pack can be saved", () => {
        // 20 emoji of four code points each, as many as a sticker keeps, make each take about 1 KB of its pack
        const emoji = ["🚀", "🔬", "🎨", "🍳", "🌾", "🎓", "🏫", "💻", "🎤", "🔧"].flatMap((job) => [
            `👩🏽\u200d${job}`,
            `👨🏽\u200d${job}`,
        ]);
        const stickers = manyStickers(100, emoji);

        const packs = planStickerPackImport(test.client, telegramSet({ stickers }));

        expect(packs.length).toBeGreaterThan(1);
        expect(packs.flatMap((pack) => pack.stickers)).toEqual(stickers);
        for (const pack of packs) {
            // As the pack will be saved, with media IDs as long as expected on the user's server
            const url = `mxc://matrix.org/${"x".repeat(32)}`;
            const uploaded = pack.stickers.map((s): NewSticker => ({
                url,
                info: { w: 256, h: 256, mimetype: "image/webp", size: 1048576, thumbnail_url: url },
                emoji: s.emoji,
            }));
            const content = newPackContent({ name: pack.name, avatarUrl: url, stickers: uploaded, meta: pack.meta });
            expect(packContentSize(content)).toBeLessThanOrEqual(MAX_PACK_CONTENT_BYTES);
        }
    });
});

describe("uploadImportedSticker", () => {
    let test: StickerTestClient;
    let abortController: AbortController;

    beforeEach(() => {
        test = setUpStickerTestClient();
        abortController = new AbortController();
        vi.mocked(prepareStickerImage).mockImplementation(async (file) => ({
            file,
            width: 100,
            height: 100,
            animated: false,
            large: false,
        }));
        vi.mocked(test.client.uploadContent).mockImplementation(async (file) => ({
            content_uri: `mxc://example.org/${await (file as Blob).text()}`,
        }));
    });

    afterEach(() => {
        ImagePackStore.of(test.client).destroy();
        vi.clearAllMocks();
    });

    it("makes the sticker ready without scaling it up, uploads it and tells its progress", async () => {
        const progressHandler = vi.fn();
        const file = new Blob(["a"], { type: "image/webp" });

        const uploaded = await uploadImportedSticker(test.client, file, { abortController, progressHandler });

        expect(prepareStickerImage).toHaveBeenCalledWith(file, { upscale: false });
        expect(uploaded).toEqual({
            url: "mxc://example.org/a",
            info: expect.objectContaining({
                w: 50,
                h: 50,
                mimetype: "image/webp",
                thumbnail_url: "mxc://example.org/a",
            }),
        });
        expect(vi.mocked(test.client.uploadContent).mock.calls[0][1]).toMatchObject({
            abortController,
            progressHandler,
        });
    });

    it("tries a failed upload once more, after the time a rate-limiting server asks for", async () => {
        const limited = new MatrixError({ errcode: "M_LIMIT_EXCEEDED", error: "Too many", retry_after_ms: 10 }, 429);
        vi.mocked(test.client.uploadContent).mockRejectedValueOnce(limited);

        await expect(uploadImportedSticker(test.client, new Blob(["a"]), { abortController })).resolves.toMatchObject({
            url: "mxc://example.org/a",
        });
        expect(test.client.uploadContent).toHaveBeenCalledTimes(2);
    });

    it("fails when the upload fails twice", async () => {
        const limited = new MatrixError({ errcode: "M_LIMIT_EXCEEDED", error: "Too many", retry_after_ms: 1 }, 429);
        vi.mocked(test.client.uploadContent).mockRejectedValue(limited);

        await expect(uploadImportedSticker(test.client, new Blob(["a"]), { abortController })).rejects.toBe(limited);
        expect(test.client.uploadContent).toHaveBeenCalledTimes(2);
    });

    it("stops waiting to try again once cancelled", async () => {
        const limited = new MatrixError(
            { errcode: "M_LIMIT_EXCEEDED", error: "Too many", retry_after_ms: 60_000 },
            429,
        );
        vi.mocked(test.client.uploadContent).mockRejectedValue(limited);

        const uploading = uploadImportedSticker(test.client, new Blob(["a"]), { abortController });
        await vi.waitFor(() => expect(test.client.uploadContent).toHaveBeenCalledTimes(1));
        abortController.abort(new DOMException("Aborted", "AbortError"));

        await expect(uploading).rejects.toMatchObject({ name: "AbortError" });
        expect(test.client.uploadContent).toHaveBeenCalledTimes(1);
    });

    it("doesn't try again an image that can't become a sticker", async () => {
        vi.mocked(prepareStickerImage).mockRejectedValue(new StickerImageProblem(StickerImageError.Undecodable));

        await expect(uploadImportedSticker(test.client, new Blob(["a"]), { abortController })).rejects.toBeInstanceOf(
            StickerImageProblem,
        );
        expect(test.client.uploadContent).not.toHaveBeenCalled();
    });

    it("cancels the upload under way when cancelled", async () => {
        vi.mocked(test.client.uploadContent).mockImplementation(
            (_file, opts?: UploadOpts) =>
                new Promise((_resolve, reject) =>
                    opts!.abortController!.signal.addEventListener("abort", () =>
                        reject(new DOMException("Aborted", "AbortError")),
                    ),
                ),
        );

        const uploading = uploadImportedSticker(test.client, new Blob(["a"]), { abortController });
        await vi.waitFor(() => expect(test.client.uploadContent).toHaveBeenCalled());
        abortController.abort();

        await expect(uploading).rejects.toMatchObject({ name: "AbortError" });
        expect(test.client.uploadContent).toHaveBeenCalledTimes(1);
    });
});

describe("findImportedPacks", () => {
    let test: StickerTestClient;

    const importedPack = (stateKey: string, from: unknown): ReturnType<typeof packEvent> =>
        packEvent(MINE, stateKey, {
            images: { cat: { url: "mxc://example.org/cat" } },
            pack: { display_name: "Cats", usage: ["sticker"], [IMPORTED_FROM]: from },
        });

    beforeEach(() => {
        test = setUpStickerTestClient();
        makeRoom(test, MINE, {
            type: ImagePackRoomType.Unstable,
            state: [
                stateEvent(MINE, EventType.RoomMember, ME, { membership: "join" }),
                importedPack("cats-1", { source: "telegram", name: "cats_BY_x" }),
                importedPack("cats-2", { source: "telegram", name: "Cats_by_x" }),
                importedPack("other-set", { source: "telegram", name: "Dogs_by_x" }),
                importedPack("other-app", { source: "discord", name: "Cats_by_x" }),
                importedPack("odd", "Cats_by_x"),
                packEvent(MINE, "made", { images: {}, pack: { display_name: "Cats" } }),
            ],
        });
    });

    afterEach(() => {
        ImagePackStore.of(test.client).destroy();
    });

    it("finds the user's packs imported from a set by its short name, whatever its case", () => {
        expect(
            findImportedPacks(test.client, "CATS_BY_X")
                .map((pack) => pack.stateKey)
                .sort(),
        ).toEqual(["cats-1", "cats-2"]);
        expect(findImportedPacks(test.client, "Birds")).toEqual([]);
    });
});
