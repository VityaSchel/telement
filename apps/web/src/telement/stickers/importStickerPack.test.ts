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

import { type ImagePackContent, ImagePackEventType } from "./imagePackEvents";
import { ImagePackRoomType } from "./imagePackRoom";
import { ImagePackStore } from "./ImagePackStore";
import { MAX_PACK_CONTENT_BYTES, MAX_STICKERS_PER_PACK, packContentSize, PackTooLargeError } from "./ImagePackWriter";
import {
    findImportedPacks,
    importStickerPack,
    PackAlreadyImportedError,
    prepareStickerPackImport,
    type StickerImportProgress,
    StickerImportNote,
} from "./importStickerPack";
import { type ParsedStickerZip, parseStickerZip, StickerZipError, type ZipSticker } from "./parseStickerZip";
import { preparePackIcon, prepareStickerImage, StickerImageError, StickerImageProblem } from "./prepareStickerImage";
import {
    makeRoom,
    ME,
    packEvent,
    setAccountData,
    setUpStickerTestClient,
    stateEvent,
    type StickerTestClient,
} from "./__mocks__/stickerTestClient";

vi.mock("./prepareStickerImage", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    prepareStickerImage: vi.fn(),
    preparePackIcon: vi.fn(),
}));

const MINE = "!mine:example.org";
const IMPORTED_FROM = "dev.hloth.telement.imported_from";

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

const manyStickers = (count: number): ZipSticker[] =>
    Array.from({ length: count }, (_, index) => sticker(`s${index}`, ["🐱"]));

describe("importStickerPack", () => {
    let test: StickerTestClient;
    /** How the stub server names an upload's media ID from the file's text. */
    let mediaId: (text: string) => string;

    const savedPacks = (): ImagePackContent[] =>
        vi
            .mocked(test.client.sendStateEvent)
            .mock.calls.filter(([, type]) => type === ImagePackEventType.Stable)
            .map(([, , content]) => content as ImagePackContent);

    const uploadedTexts = (): Promise<string[]> =>
        Promise.all(vi.mocked(test.client.uploadContent).mock.calls.map(([file]) => (file as Blob).text()));

    beforeEach(() => {
        test = setUpStickerTestClient();
        mediaId = (text) => text;
        vi.mocked(prepareStickerImage).mockImplementation(async (file) => ({
            file,
            width: 512,
            height: 512,
            animated: false,
            large: false,
        }));
        vi.mocked(preparePackIcon).mockImplementation(async (file) => new Blob([file], { type: "image/webp" }));
        vi.mocked(test.client.uploadContent).mockImplementation(async (file) => ({
            content_uri: `mxc://example.org/${mediaId(await (file as Blob).text())}`,
        }));
        vi.mocked(test.client.setAccountData).mockImplementation(async (type, content) => {
            setAccountData(test, type, content);
            return {};
        });
        makeRoom(test, MINE, {
            type: ImagePackRoomType.Unstable,
            state: [
                stateEvent(MINE, EventType.RoomMember, ME, { membership: "join" }),
                stateEvent(MINE, EventType.RoomPowerLevels, "", { users: { [ME]: 100 }, state_default: 100 }),
            ],
        });
    });

    afterEach(() => {
        ImagePackStore.of(test.client).destroy();
        vi.clearAllMocks();
    });

    it("imports the still stickers into one pack of the user's, with their emoji, the set's icon and its source", async () => {
        const result = await importStickerPack(test.client, telegramSet());

        expect(result).toEqual({
            packs: [{ roomId: MINE, stateKey: expect.stringMatching(/^cats-[a-z0-9]{6}$/) }],
            imported: 2,
            skipped: { animated: 1, video: 2, invalid: 0 },
            withoutEmoji: 0,
            notes: [],
        });
        const [content] = savedPacks();
        expect(content.pack).toEqual({
            display_name: "Cats",
            avatar_url: "mxc://example.org/icon",
            usage: ["sticker"],
            [IMPORTED_FROM]: { source: "telegram", name: "Cats_by_x" },
        });
        expect(content.images).toEqual({
            smiley_cat: expect.objectContaining({
                url: "mxc://example.org/a",
                body: "😺",
                info: expect.objectContaining({ "w": 256, "h": 256, "dev.hloth.telement.emoji": ["😺"] }),
            }),
            wave: expect.objectContaining({
                url: "mxc://example.org/b",
                body: "👋",
                info: expect.objectContaining({ "dev.hloth.telement.emoji": ["👋", "🐱"] }),
            }),
        });
        expect(vi.mocked(test.client.sendStateEvent).mock.calls.map(([, type]) => type)).toEqual([
            ImagePackEventType.Stable,
            ImagePackEventType.Unstable,
        ]);
        expect(ImagePackStore.of(test.client).isPackEnabled(MINE, result.packs[0].stateKey)).toBe(true);
        expect(test.client.createRoom).not.toHaveBeenCalled();
    });

    it("imports a zip the bot made, from end to end", async () => {
        const fixture = fileURLToPath(import.meta.resolve("../../../test/unit-tests/stickers/Telement_fixture.zip"));
        const parsed = await parseStickerZip(new Blob([fs.readFileSync(fixture).slice()]));
        vi.mocked(test.client.uploadContent).mockImplementation(async (file) => ({
            content_uri: `mxc://example.org/${(file as Blob).size}`,
        }));

        const result = await importStickerPack(test.client, parsed);

        expect(result).toMatchObject({ imported: 2, skipped: { animated: 1, video: 1, invalid: 0 } });
        const [content] = savedPacks();
        expect(content.pack).toMatchObject({
            display_name: 'Telement <fixture> & "friends"',
            avatar_url: "mxc://example.org/962",
            [IMPORTED_FROM]: { source: "telegram", name: "Telement_fixture" },
        });
        expect(Object.values(content.images!).map((image) => [image.url, image.body])).toEqual([
            ["mxc://example.org/4838", "😀"],
            ["mxc://example.org/2004", "👍"],
        ]);
    });

    it("leaves the pack showing its first sticker when the set has no icon, or its icon can't be used", async () => {
        await importStickerPack(test.client, telegramSet({ icon: undefined }));
        vi.mocked(preparePackIcon).mockRejectedValue(new StickerImageProblem(StickerImageError.Undecodable));
        await importStickerPack(test.client, telegramSet(), { allowDuplicate: true });

        expect(savedPacks().map((content) => content.pack?.avatar_url)).toEqual([undefined, undefined]);
    });

    it("tells of its progress after each sticker, then while it saves", async () => {
        const progress: StickerImportProgress[] = [];

        await importStickerPack(test.client, telegramSet(), { onProgress: (step) => progress.push(step) });

        expect(progress).toEqual([
            { done: 0, total: 2, stage: "uploading" },
            { done: 1, total: 2, stage: "uploading" },
            { done: 2, total: 2, stage: "uploading" },
            { done: 2, total: 2, stage: "saving" },
        ]);
    });

    it("leaves out and counts stickers whose image can't be read, and fails when none is left", async () => {
        vi.mocked(prepareStickerImage).mockImplementation(async (file) => {
            if ((await file.text()) === "b") throw new StickerImageProblem(StickerImageError.Undecodable);
            return { file, width: 512, height: 512, animated: false, large: false };
        });

        const result = await importStickerPack(test.client, telegramSet());

        expect(result).toMatchObject({ imported: 1, skipped: { animated: 1, video: 2, invalid: 1 } });
        expect(Object.keys(savedPacks()[0].images!)).toEqual(["smiley_cat"]);

        vi.mocked(prepareStickerImage).mockRejectedValue(new StickerImageProblem(StickerImageError.Undecodable));
        await expect(importStickerPack(test.client, telegramSet(), { allowDuplicate: true })).rejects.toMatchObject({
            reason: StickerZipError.Empty,
            skipped: { animated: 1, video: 2, invalid: 2 },
        });
        expect(savedPacks()).toHaveLength(1);
    });

    it("tries a failed upload once more, after the time a rate-limiting server asks for", async () => {
        const limited = new MatrixError({ errcode: "M_LIMIT_EXCEEDED", error: "Too many", retry_after_ms: 10 }, 429);
        vi.mocked(test.client.uploadContent).mockRejectedValueOnce(limited);

        await expect(importStickerPack(test.client, telegramSet({ icon: undefined }))).resolves.toMatchObject({
            imported: 2,
        });
        expect((await uploadedTexts()).sort()).toEqual(["a", "a", "b"]);
    });

    it("fails, saving nothing, when an upload fails twice", async () => {
        const limited = new MatrixError({ errcode: "M_LIMIT_EXCEEDED", error: "Too many", retry_after_ms: 1 }, 429);
        vi.mocked(test.client.uploadContent).mockImplementation(async (file) => {
            const text = await (file as Blob).text();
            if (text === "b") throw limited;
            return { content_uri: `mxc://example.org/${text}` };
        });

        await expect(importStickerPack(test.client, telegramSet({ icon: undefined }))).rejects.toBe(limited);
        expect((await uploadedTexts()).filter((text) => text === "b")).toHaveLength(2);
        expect(test.client.sendStateEvent).not.toHaveBeenCalled();
    });

    it("stops when cancelled, cancelling the uploads under way and saving nothing", async () => {
        const signals: AbortSignal[] = [];
        vi.mocked(test.client.uploadContent).mockImplementation(
            (_file, opts?: UploadOpts) =>
                new Promise((_resolve, reject) => {
                    const signal = opts!.abortController!.signal;
                    signals.push(signal);
                    signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
                }),
        );
        const controller = new AbortController();
        const progress = vi.fn();

        const importing = importStickerPack(test.client, telegramSet({ icon: undefined }), {
            signal: controller.signal,
            onProgress: progress,
        });
        await vi.waitFor(() => expect(signals).toHaveLength(2));
        controller.abort();

        await expect(importing).rejects.toMatchObject({ name: "AbortError" });
        expect(signals.every((signal) => signal.aborted)).toBe(true);
        expect(progress).toHaveBeenCalledTimes(1);
        expect(test.client.sendStateEvent).not.toHaveBeenCalled();
    });

    it("does nothing when cancelled before it starts", async () => {
        const controller = new AbortController();
        controller.abort();

        await expect(
            importStickerPack(test.client, telegramSet(), { signal: controller.signal }),
        ).rejects.toMatchObject({ name: "AbortError" });
        expect(test.client.uploadContent).not.toHaveBeenCalled();
    });

    describe("a set imported before", () => {
        const importedPack = (stateKey: string, from: unknown): ReturnType<typeof packEvent> =>
            packEvent(MINE, stateKey, {
                images: { cat: { url: "mxc://example.org/cat" } },
                pack: { display_name: "Cats", usage: ["sticker"], [IMPORTED_FROM]: from },
            });

        beforeEach(() => {
            test.rooms
                .get(MINE)!
                .currentState.setStateEvents([
                    importedPack("cats-1", { source: "telegram", name: "cats_BY_x" }),
                    importedPack("cats-2", { source: "telegram", name: "Cats_by_x" }),
                    importedPack("other-set", { source: "telegram", name: "Dogs_by_x" }),
                    importedPack("other-app", { source: "discord", name: "Cats_by_x" }),
                    importedPack("odd", "Cats_by_x"),
                    packEvent(MINE, "made", { images: {}, pack: { display_name: "Cats" } }),
                ]);
        });

        it("is found by the set's short name, whatever its case", () => {
            expect(
                findImportedPacks(test.client, "CATS_BY_X")
                    .map((pack) => pack.stateKey)
                    .sort(),
            ).toEqual(["cats-1", "cats-2"]);
            expect(findImportedPacks(test.client, "Birds")).toEqual([]);
        });

        it("isn't imported again unless allowed, before anything is uploaded", async () => {
            const refused = importStickerPack(test.client, telegramSet());

            await expect(refused).rejects.toBeInstanceOf(PackAlreadyImportedError);
            await expect(refused).rejects.toMatchObject({
                packs: [
                    expect.objectContaining({ stateKey: "cats-1" }),
                    expect.objectContaining({ stateKey: "cats-2" }),
                ],
            });
            expect(test.client.uploadContent).not.toHaveBeenCalled();

            await expect(
                importStickerPack(test.client, telegramSet(), { allowDuplicate: true }),
            ).resolves.toMatchObject({
                imported: 2,
            });
        });
    });

    describe("a set too large for one pack", () => {
        it("is split into numbered packs of 120 stickers at most, the set's icon on the first", async () => {
            const result = await importStickerPack(test.client, telegramSet({ stickers: manyStickers(130) }));

            expect(result).toMatchObject({ imported: 130, notes: [StickerImportNote.Split] });
            expect(result.packs).toHaveLength(2);
            const [first, second] = savedPacks();
            expect([first.pack?.display_name, Object.keys(first.images!).length, first.pack?.avatar_url]).toEqual([
                "Cats (1)",
                MAX_STICKERS_PER_PACK,
                "mxc://example.org/icon",
            ]);
            expect([second.pack?.display_name, Object.keys(second.images!).length, second.pack?.avatar_url]).toEqual([
                "Cats (2)",
                10,
                undefined,
            ]);
            expect(second.pack?.[IMPORTED_FROM]).toEqual({ source: "telegram", name: "Cats_by_x" });
            const store = ImagePackStore.of(test.client);
            expect(result.packs.every(({ roomId, stateKey }) => store.isPackEnabled(roomId, stateKey))).toBe(true);
        });

        it("is split by the size of its content too, keeping the stickers' order", async () => {
            // Long media IDs make each sticker take about 1 KB of the pack's content
            mediaId = (text) => text.padEnd(500, "x");

            const result = await importStickerPack(test.client, telegramSet({ stickers: manyStickers(100) }));

            const contents = savedPacks();
            expect(contents.length).toBeGreaterThan(1);
            expect(result.packs).toHaveLength(contents.length);
            for (const content of contents) {
                expect(packContentSize(content)).toBeLessThanOrEqual(MAX_PACK_CONTENT_BYTES);
                expect(Object.keys(content.images!).length).toBeLessThan(MAX_STICKERS_PER_PACK);
            }
            const urls = contents.flatMap((content) =>
                Object.values(content.images!)
                    .sort((a, b) => a["fi.mau.msc4389.order"]! - b["fi.mau.msc4389.order"]!)
                    .map((image) => image.url),
            );
            expect(urls).toEqual(
                manyStickers(100).map((_, index) => `mxc://example.org/${`s${index}`.padEnd(500, "x")}`),
            );
        });

        it("fails, saving nothing, when a single sticker can't fit in a pack", async () => {
            mediaId = (text) => text.padEnd(40_000, "x");

            await expect(importStickerPack(test.client, telegramSet())).rejects.toBeInstanceOf(PackTooLargeError);
            expect(test.client.sendStateEvent).not.toHaveBeenCalled();
        });
    });

    it.each([
        ["mask", [StickerImportNote.MaskAsRegular]],
        ["custom_emoji", [StickerImportNote.CustomEmojiAsStickers]],
    ] as const)("imports a %s set as a sticker pack, saying so", async (stickerType, notes) => {
        const result = await importStickerPack(test.client, telegramSet({ stickerType }));

        expect(result.notes).toEqual(notes);
        expect(savedPacks()[0].pack?.usage).toEqual(["sticker"]);
    });
});

describe("prepareStickerPackImport", () => {
    let test: StickerTestClient;

    beforeEach(() => {
        test = setUpStickerTestClient();
        vi.mocked(prepareStickerImage).mockImplementation(async (file) => ({
            file,
            width: 512,
            height: 384,
            animated: false,
            large: false,
        }));
        vi.mocked(preparePackIcon).mockImplementation(async (file) => new Blob([file], { type: "image/webp" }));
        vi.mocked(test.client.uploadContent).mockImplementation(async (file) => ({
            content_uri: `mxc://example.org/${await (file as Blob).text()}`,
        }));
    });

    afterEach(() => {
        ImagePackStore.of(test.client).destroy();
        vi.clearAllMocks();
    });

    it("makes the pack ready for the editor without saving anything, counting stickers without emoji", async () => {
        const prepared = await prepareStickerPackImport(
            test.client,
            telegramSet({ stickers: [sticker("a", ["😺"]), sticker("b", [])], stickerType: "mask" }),
        );

        expect(prepared).toEqual({
            packs: [
                {
                    name: "Cats",
                    avatarUrl: "mxc://example.org/icon",
                    stickers: [
                        {
                            url: "mxc://example.org/a",
                            info: expect.objectContaining({ w: 256, h: 192 }),
                            emoji: ["😺"],
                        },
                        { url: "mxc://example.org/b", info: expect.objectContaining({ w: 256, h: 192 }), emoji: [] },
                    ],
                    meta: { [IMPORTED_FROM]: { source: "telegram", name: "Cats_by_x" } },
                },
            ],
            skipped: { animated: 1, video: 2, invalid: 0 },
            withoutEmoji: 1,
            notes: [StickerImportNote.MaskAsRegular],
        });
        expect(test.client.sendStateEvent).not.toHaveBeenCalled();
        expect(test.client.createRoom).not.toHaveBeenCalled();
        expect(test.client.setAccountData).not.toHaveBeenCalled();
    });
});
