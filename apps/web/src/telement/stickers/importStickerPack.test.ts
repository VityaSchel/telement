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
import {
    deleteLeftoverImportedPacks,
    findImportedPacks,
    leftoverImportedPacks,
    planStickerPackImport,
    uploadImportedSticker,
} from "./importStickerPack";
import { type ParsedStickerZip, parseStickerZip, type ZipSticker } from "./parseStickerZip";
import { prepareStickerImage, StickerImageError, StickerImageProblem } from "./prepareStickerImage";
import {
    makeRoom,
    ME,
    packEvent,
    setUpStickerTestClient,
    stateEvent,
    type StickerTestClient,
    updateRoomState,
} from "./__mocks__/stickerTestClient";

vi.mock("./prepareStickerImage", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    prepareStickerImage: vi.fn(),
}));

const MINE = "!mine:example.org";
const IMPORTED_FROM = "dev.hloth.telement.imported_from";
/** An import's ID: 16 random bytes as unpadded base64url. */
const IMPORT_ID = /^[\w-]{22}$/;

/** What a pack of an import records of it, by the import's ID and the pack's part. */
const importRef = (id: unknown, part: number, parts: number, name = "Cats_by_x"): Record<string, unknown> => ({
    source: "telegram",
    name,
    import: id,
    part,
    parts,
});

/** The `pack` part's fields an import's pack is planned with. */
const importRecord = (id: unknown, part: number, parts: number): Record<string, unknown> => ({
    [IMPORTED_FROM]: importRef(id, part, parts),
});

/** A pack in the user's pack room imported from the Cats set, recording `from` as where it came from. */
const importedPack = (stateKey: string, name: string, from: unknown, ts?: number): ReturnType<typeof packEvent> =>
    packEvent(
        MINE,
        stateKey,
        {
            images: { cat: { url: "mxc://example.org/cat" } },
            pack: { display_name: name, usage: ["sticker"], [IMPORTED_FROM]: from },
        },
        { ts },
    );

/** Sets up the user's pack room with these packs, which they may change. */
const packRoom = (test: StickerTestClient, packs: ReturnType<typeof packEvent>[]): void => {
    makeRoom(test, MINE, {
        type: ImagePackRoomType.Unstable,
        state: [
            stateEvent(MINE, EventType.RoomMember, ME, { membership: "join" }),
            stateEvent(MINE, EventType.RoomPowerLevels, "", { users: { [ME]: 100 } }),
            ...packs,
        ],
    });
};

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
    skipped: 3,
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
                meta: importRecord(expect.stringMatching(IMPORT_ID), 1, 1),
                skipped: 3,
                replaces: undefined,
            },
        ]);
        expect(test.client.uploadContent).not.toHaveBeenCalled();
        expect(test.client.sendStateEvent).not.toHaveBeenCalled();
    });

    it("gives each import a new random ID", () => {
        const ids = [telegramSet(), telegramSet()].map(
            (parsed) => planStickerPackImport(test.client, parsed)[0].meta[IMPORTED_FROM]?.import,
        );

        expect(ids[0]).toMatch(IMPORT_ID);
        expect(ids[1]).toMatch(IMPORT_ID);
        expect(ids[0]).not.toBe(ids[1]);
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
            skipped: 0,
        });
        expect(pack.stickers.map((s) => [s.kind, s.blob.size, s.emoji])).toEqual([
            ["still", 4838, ["😀"]],
            ["animated", 509, ["🐱"]],
            ["video", 48154, []],
            ["still", 2004, ["👍"]],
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
        // Both parts of the one import, each with its place among them
        const id = packs[0].meta[IMPORTED_FROM]?.import;
        expect(id).toMatch(IMPORT_ID);
        expect(packs.map((pack) => pack.meta)).toEqual([importRecord(id, 1, 2), importRecord(id, 2, 2)]);
    });

    describe("updating an import", () => {
        it("writes over its parts in order, keeping its ID, and creates those past them with the same ID", () => {
            packRoom(test, [importedPack("cats", "Cats", importRef("imp", 1, 1))]);
            const [group] = findImportedPacks(test.client, "Cats_by_x");

            const packs = planStickerPackImport(test.client, telegramSet({ stickers: manyStickers(130) }), group);

            expect(packs.map((pack) => [pack.name, pack.replaces, pack.meta])).toEqual([
                ["Cats (1)", { roomId: MINE, stateKey: "cats" }, importRecord("imp", 1, 2)],
                ["Cats (2)", undefined, importRecord("imp", 2, 2)],
            ]);
            expect(leftoverImportedPacks(group, packs)).toEqual([]);
        });

        it("leaves over the parts a set that shrank no longer needs", () => {
            packRoom(test, [
                importedPack("cats-2", "Cats (2)", importRef("imp", 2, 2)),
                importedPack("cats-1", "Cats (1)", importRef("imp", 1, 2)),
            ]);
            const [group] = findImportedPacks(test.client, "Cats_by_x");

            const packs = planStickerPackImport(test.client, telegramSet({ stickers: manyStickers(12) }), group);

            expect(packs.map((pack) => [pack.name, pack.replaces, pack.meta])).toEqual([
                ["Cats", { roomId: MINE, stateKey: "cats-1" }, importRecord("imp", 1, 1)],
            ]);
            expect(leftoverImportedPacks(group, packs).map((pack) => pack.stateKey)).toEqual(["cats-2"]);
        });

        it("gives a pack recorded without an import ID a new one, and never leaves it over", () => {
            packRoom(test, [importedPack("cats", "Cats", { source: "telegram", name: "Cats_by_x" })]);
            const [group] = findImportedPacks(test.client, "Cats_by_x");

            const packs = planStickerPackImport(test.client, telegramSet(), group);

            expect(packs.map((pack) => [pack.replaces, pack.meta])).toEqual([
                [{ roomId: MINE, stateKey: "cats" }, importRecord(expect.stringMatching(IMPORT_ID), 1, 1)],
            ]);
            expect(leftoverImportedPacks(group, [])).toEqual([]);
        });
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

    it("makes the sticker ready without scaling it up, says so, uploads it and tells its progress", async () => {
        const progressHandler = vi.fn();
        const onPrepared = vi.fn();
        const file = new Blob(["a"], { type: "image/webp" });

        const uploaded = await uploadImportedSticker(test.client, file, {
            abortController,
            progressHandler,
            onPrepared,
        });

        expect(prepareStickerImage).toHaveBeenCalledWith(file, { upscale: false, signal: abortController.signal });
        expect(onPrepared).toHaveBeenCalledWith(expect.objectContaining({ file, width: 100, animated: false }));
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

    it("uploads a video sticker, and the still of its first frame as its thumbnail", async () => {
        const video = new Blob(["v"], { type: "video/webm" });
        vi.mocked(prepareStickerImage).mockResolvedValue({
            file: video,
            width: 512,
            height: 300,
            animated: true,
            still: { file: new Blob(["s"], { type: "image/webp" }), width: 256, height: 150 },
            large: false,
        });

        const uploaded = await uploadImportedSticker(test.client, video, { abortController });

        expect(uploaded).toEqual({
            url: "mxc://example.org/v",
            info: {
                "w": 256,
                "h": 150,
                "mimetype": "video/webm",
                "size": 1,
                "is_animated": true,
                "org.matrix.msc4230.is_animated": true,
                "thumbnail_url": "mxc://example.org/s",
                "thumbnail_info": { w: 256, h: 150, mimetype: "image/webp", size: 1 },
            },
        });
    });

    it("doesn't upload a sticker removed while it was made ready, such as an animation being converted", async () => {
        vi.mocked(prepareStickerImage).mockImplementation(async (file) => {
            abortController.abort(new DOMException("Aborted", "AbortError"));
            return { file, width: 512, height: 512, animated: true, large: false };
        });

        await expect(uploadImportedSticker(test.client, new Blob(["a"]), { abortController })).rejects.toMatchObject({
            name: "AbortError",
        });
        expect(test.client.uploadContent).not.toHaveBeenCalled();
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

    beforeEach(() => {
        test = setUpStickerTestClient();
    });

    afterEach(() => {
        ImagePackStore.of(test.client).destroy();
    });

    /** The groups found for the Cats set, each as its packs' state keys. */
    const groups = (name = "CATS_BY_X"): Array<[string | undefined, Array<string | undefined>]> =>
        findImportedPacks(test.client, name).map((group) => [group.id, group.packs.map((pack) => pack.stateKey)]);

    it("finds the user's packs imported from a set by its short name, whatever its case", () => {
        packRoom(test, [
            importedPack("cats", "Cats", importRef("imp", 1, 1, "cats_BY_x")),
            importedPack("other-set", "Dogs", importRef("dogs", 1, 1, "Dogs_by_x")),
            importedPack("other-app", "Cats", { source: "discord", name: "Cats_by_x", import: "imp", part: 1 }),
            importedPack("odd", "Cats", "Cats_by_x"),
            packEvent(MINE, "made", { images: {}, pack: { display_name: "Cats" } }),
        ]);

        expect(groups()).toEqual([["imp", ["cats"]]]);
        expect(findImportedPacks(test.client, "Birds")).toEqual([]);
    });

    it("groups the parts of one import by its ID, in the order of their parts", () => {
        packRoom(test, [
            importedPack("b", "Cats (2)", importRef("imp", 2, 3)),
            importedPack("c", "Cats (3)", importRef("imp", 3, 3)),
            importedPack("a", "Cats (1)", importRef("imp", 1, 3)),
        ]);

        expect(groups()).toEqual([["imp", ["a", "b", "c"]]]);
    });

    it("tells two imports of the same set apart, the one written last first", () => {
        packRoom(test, [
            importedPack("old-1", "Cats (1)", importRef("old", 1, 2), 100),
            importedPack("old-2", "Cats (2)", importRef("old", 2, 2), 300),
            importedPack("new", "Cats", importRef("new", 1, 1), 200),
        ]);
        expect(groups()).toEqual([
            ["old", ["old-1", "old-2"]],
            ["new", ["new"]],
        ]);

        updateRoomState(test, test.rooms.get(MINE)!, [importedPack("new", "Cats", importRef("new", 1, 1), 400)]);
        expect(groups()).toEqual([
            ["new", ["new"]],
            ["old", ["old-1", "old-2"]],
        ]);
    });

    it("makes each pack recorded without an import ID a group of its own", () => {
        packRoom(test, [
            importedPack("legacy-1", "Cats (1)", { source: "telegram", name: "Cats_by_x" }, 100),
            importedPack("legacy-2", "Cats (2)", { source: "telegram", name: "Cats_by_x", import: "" }, 200),
            importedPack("cats", "Cats", importRef("imp", 1, 1), 300),
        ]);

        expect(groups()).toEqual([
            ["imp", ["cats"]],
            [undefined, ["legacy-2"]],
            [undefined, ["legacy-1"]],
        ]);
    });

    it("leaves out a pack the user made, whatever its name", () => {
        packRoom(test, [
            importedPack("cats-1", "Cats (1)", importRef("imp", 1, 1)),
            packEvent(MINE, "made", {
                images: { cat: { url: "mxc://example.org/cat" } },
                pack: { display_name: "Cats (2)", usage: ["sticker"] },
            }),
        ]);

        expect(groups()).toEqual([["imp", ["cats-1"]]]);
    });
});

describe("deleteLeftoverImportedPacks", () => {
    let test: StickerTestClient;

    beforeEach(() => {
        test = setUpStickerTestClient();
        packRoom(test, [
            importedPack("cats-1", "Cats", importRef("imp", 1, 3)),
            importedPack("cats-2", "Cats (2)", importRef("imp", 2, 3)),
            importedPack("cats-3", "Cats (3)", importRef("imp", 3, 3)),
        ]);
    });

    afterEach(() => {
        ImagePackStore.of(test.client).destroy();
    });

    /** The state keys of the packs deleted, by the empty content written under the stable name. */
    const deleted = (): string[] =>
        vi
            .mocked(test.client.sendStateEvent)
            .mock.calls.filter(([, type, content]) => type === "m.room.image_pack" && Object.keys(content).length === 0)
            .map(([, , , stateKey]) => stateKey!);

    it("deletes the packs an update left over, under both names", async () => {
        const [group] = findImportedPacks(test.client, "Cats_by_x");

        await expect(deleteLeftoverImportedPacks(test.client, group, group.packs.slice(1))).resolves.toBe(true);

        expect(deleted()).toEqual(["cats-2", "cats-3"]);
        expect(test.client.sendStateEvent).toHaveBeenCalledWith(MINE, "im.ponies.room_emotes", {}, "cats-3");
    });

    it("keeps a pack whose record no longer names the import, as after a change on another device", async () => {
        const [group] = findImportedPacks(test.client, "Cats_by_x");
        updateRoomState(test, test.rooms.get(MINE)!, [
            importedPack("cats-2", "Cats (2)", importRef("other", 1, 1)),
            importedPack("cats-3", "Cats (3)", { source: "telegram", name: "Cats_by_x" }),
        ]);

        await expect(deleteLeftoverImportedPacks(test.client, group, group.packs.slice(1))).resolves.toBe(true);

        expect(deleted()).toEqual([]);
    });

    it("never deletes for a pack recorded without an import ID", async () => {
        const [group] = findImportedPacks(test.client, "Cats_by_x");

        await expect(deleteLeftoverImportedPacks(test.client, { packs: group.packs }, group.packs)).resolves.toBe(true);

        expect(deleted()).toEqual([]);
    });

    it("says when a pack couldn't be deleted, and deletes the others", async () => {
        const [group] = findImportedPacks(test.client, "Cats_by_x");
        vi.mocked(test.client.sendStateEvent).mockRejectedValueOnce(new Error("offline"));

        await expect(deleteLeftoverImportedPacks(test.client, group, group.packs.slice(1))).resolves.toBe(false);

        expect(test.client.sendStateEvent).toHaveBeenCalledWith(MINE, "m.room.image_pack", {}, "cats-3");
    });
});
