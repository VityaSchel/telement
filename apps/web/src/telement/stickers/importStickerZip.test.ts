/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventType } from "matrix-js-sdk/src/matrix";

import Modal from "../../Modal";
import NonUrgentToastStore from "../../stores/NonUrgentToastStore";
import QuestionDialog from "../../components/views/dialogs/QuestionDialog";
import { ImagePackRoomType } from "./imagePackRoom";
import { ImagePackStore } from "./ImagePackStore";
import { importStickerZip, STICKER_ZIP_BOT } from "./importStickerZip";
import { openImportEditor } from "./openPackEditor";
import { importGifZip } from "../gifs/importGifZip";
import {
    fakeTgs,
    fakeWebm,
    fakeWebp,
    manifestSticker,
    telegramManifest,
    telegramStickersZip,
} from "./__mocks__/telegramStickersZip";
import {
    makeRoom,
    ME,
    packEvent,
    setUpStickerTestClient,
    stateEvent,
    type StickerTestClient,
} from "./__mocks__/stickerTestClient";

vi.mock("./openPackEditor", () => ({ openImportEditor: vi.fn() }));
vi.mock("../gifs/importGifZip", () => ({ importGifZip: vi.fn() }));

const MINE = "!mine:example.org";
const IMPORTED_FROM = "dev.hloth.telement.imported_from";

/**
 * A zip of the Cats set from the bot, of `count` still stickers, and animated and video ones if asked, whose files are
 * only right in their first bytes, or not even there when asked.
 */
function catsZip(count = 2, { animated = 0, video = 0, damaged = false } = {}): File {
    const name = (index: number, extension: string): string => `${String(index + 1).padStart(3, "0")}.${extension}`;
    const stickers = [
        ...Array.from({ length: count }, (_, index) => manifestSticker(name(index, "webp"))),
        ...Array.from({ length: animated }, (_, index) =>
            manifestSticker(name(count + index, "tgs"), { kind: "animated" }),
        ),
        ...Array.from({ length: video }, (_, index) =>
            manifestSticker(name(count + animated + index, "webm"), { kind: "video" }),
        ),
    ];
    const fake = { still: fakeWebp, animated: fakeTgs, video: fakeWebm };
    const files = Object.fromEntries(
        stickers.map(({ file, kind }) => [
            file as string,
            damaged ? "media" : fake[kind as keyof typeof fake](file as string),
        ]),
    );
    const zip = telegramStickersZip(telegramManifest({ name: "Cats_by_x", title: "Cats", stickers }), files);
    return new File([zip], "Cats_by_x.zip", { type: "application/zip" });
}

describe("importStickerZip", () => {
    let test: StickerTestClient;

    const toasts = (): string[] =>
        vi.mocked(NonUrgentToastStore.instance.addToast).mock.calls.map(([toast]) => {
            // The toast is a function component rendering its text
            const renderToast = toast as unknown as () => { props: { children: string } };
            return renderToast().props.children;
        });

    const reviewed = (): Array<[string, number, unknown]> =>
        vi.mocked(openImportEditor).mock.calls.map(([, draft]) => [draft.name, draft.stickers.length, draft.replaces]);

    /** The import IDs and parts the reviewed packs record. */
    const recorded = (): Array<[unknown, unknown, unknown]> =>
        vi.mocked(openImportEditor).mock.calls.map(([, { meta }]) => {
            const from = meta[IMPORTED_FROM];
            return [from?.import, from?.part, from?.parts];
        });

    /** The state keys of the packs deleted, by the empty content written under the stable name. */
    const deleted = (): string[] =>
        vi
            .mocked(test.client.sendStateEvent)
            .mock.calls.filter(([, type, content]) => type === "m.room.image_pack" && Object.keys(content).length === 0)
            .map(([, , , stateKey]) => stateKey!);

    /** Answers the "Update …?" question with one of its buttons, and returns what it was asked with. */
    const answerWith = (button: "update" | "new" | "cancel") => {
        const close = vi.fn();
        let props: Record<string, unknown> = {};
        let resolve: (value: [boolean?]) => void = () => {};
        const finished = new Promise<[boolean?]>((done) => (resolve = done));
        close.mockImplementation(() => resolve([]));
        vi.spyOn(Modal, "createDialog").mockImplementation((_component, dialogProps) => {
            props = dialogProps as Record<string, unknown>;
            queueMicrotask(() => {
                if (button === "update") resolve([true]);
                else if (button === "cancel") resolve([false]);
                else (props.extraButtons as ReactElement<{ onClick: () => void }>).props.onClick();
            });
            return { close, finished } as never;
        });
        return () => props;
    };

    beforeEach(() => {
        test = setUpStickerTestClient();
        vi.spyOn(NonUrgentToastStore.instance, "addToast");
        vi.mocked(openImportEditor).mockResolvedValue(true);
        makeRoom(test, MINE, {
            type: ImagePackRoomType.Unstable,
            state: [
                stateEvent(MINE, EventType.RoomMember, ME, { membership: "join" }),
                stateEvent(MINE, EventType.RoomPowerLevels, "", { users: { [ME]: 100 } }),
            ],
        });
    });

    afterEach(() => {
        ImagePackStore.of(test.client).destroy();
        vi.restoreAllMocks();
        vi.mocked(openImportEditor).mockReset();
    });

    it("hands a zip of forwarded GIFs to the GIF import", async () => {
        const manifest = { format: "telegram-stickers-zip", version: 2, source: "telegram", content: "gifs", gifs: [] };
        const zip = telegramStickersZip(manifest, {});
        const file = new File([zip], "gifs.zip", { type: "application/zip" });

        await importStickerZip(test.client, file);

        expect(importGifZip).toHaveBeenCalledWith(test.client, file);
        expect(openImportEditor).not.toHaveBeenCalled();
    });

    it("opens the editor on the set at once, to review before saving", async () => {
        const fixture = fileURLToPath(import.meta.resolve("../../../test/unit-tests/stickers/Telement_fixture.zip"));
        const file = new File([fs.readFileSync(fixture)], "Telement_fixture.zip");

        await importStickerZip(test.client, file);

        expect(openImportEditor).toHaveBeenCalledTimes(1);
        const [client, draft] = vi.mocked(openImportEditor).mock.calls[0];
        expect(client).toBe(test.client);
        expect(draft).toMatchObject({
            name: 'Telement <fixture> & "friends"',
            icon: expect.any(Blob),
            meta: { [IMPORTED_FROM]: { source: "telegram", name: "Telement_fixture" } },
            skipped: 0,
            replaces: undefined,
        });
        expect(draft.stickers.map((sticker) => [sticker.kind, sticker.emoji])).toEqual([
            ["still", ["😀"]],
            ["animated", ["🐱"]],
            ["video", []],
            ["still", ["👍"]],
        ]);
        expect(toasts()).toEqual([]);
    });

    it("imports a set of animated and video stickers only, as they come in like still ones", async () => {
        await importStickerZip(test.client, catsZip(0, { animated: 1, video: 1 }));

        expect(toasts()).toEqual([]);
        expect(vi.mocked(openImportEditor).mock.calls[0][1].stickers.map((sticker) => sticker.kind)).toEqual([
            "animated",
            "video",
        ]);
    });

    it("reviews a set split in two one pack at a time, the second once the first is saved", async () => {
        let saveFirst: (saved: boolean) => void = () => {};
        vi.mocked(openImportEditor).mockImplementationOnce(() => new Promise((resolve) => (saveFirst = resolve)));

        const importing = importStickerZip(test.client, catsZip(130));
        await vi.waitFor(() => expect(reviewed()).toEqual([["Cats (1)", 120, undefined]]));
        saveFirst(true);
        await importing;

        expect(reviewed()).toEqual([
            ["Cats (1)", 120, undefined],
            ["Cats (2)", 10, undefined],
        ]);
    });

    it("stops at a part of a split set closed without saving", async () => {
        vi.mocked(openImportEditor).mockResolvedValueOnce(false);

        await importStickerZip(test.client, catsZip(130));

        expect(reviewed()).toEqual([["Cats (1)", 120, undefined]]);
    });

    describe("refuses in a toast, saying why,", () => {
        const zipOf = (manifest: Record<string, unknown>): File =>
            new File([telegramStickersZip(manifest, { "001.webp": fakeWebp("1") })], "set.zip");

        it.each([
            [
                "a file that isn't a zip",
                new File(["not a zip"], "cats.webp"),
                "This file isn't a zip, or it's damaged.",
            ],
            [
                "a zip of something else",
                new File([telegramStickersZip("{}")], "photos.zip"),
                `This zip isn't a sticker set from @${STICKER_ZIP_BOT}.`,
            ],
            [
                "a zip of another format",
                zipOf(telegramManifest({ format: "other", stickers: [manifestSticker("001.webp")] })),
                `This zip isn't a sticker set from @${STICKER_ZIP_BOT}.`,
            ],
            [
                "a zip from a newer bot",
                zipOf(telegramManifest({ version: 2, stickers: [manifestSticker("001.webp")] })),
                "This zip needs a newer version of Telement.",
            ],
            [
                "a damaged zip",
                zipOf(telegramManifest({ name: "../cats", stickers: [manifestSticker("001.webp")] })),
                "This sticker zip is damaged and can't be imported.",
            ],
            [
                "a set whose stickers can't be read",
                catsZip(1, { animated: 1, video: 1, damaged: true }),
                "None of this set's stickers can be read.",
            ],
        ])("%s", async (_, file, text) => {
            await importStickerZip(test.client, file);

            expect(toasts()).toEqual([text]);
            expect(openImportEditor).not.toHaveBeenCalled();
        });

        it("a zip too large to be a sticker set, without reading it", async () => {
            const huge = new File(["not read"], "huge.zip");
            Object.defineProperty(huge, "size", { value: 65 * 1024 * 1024 });

            await importStickerZip(test.client, huge);

            expect(toasts()).toEqual(["This zip is too large to be a sticker set."]);
        });
    });

    describe("a set imported before", () => {
        /** A pack of the user's imported from the Cats set, recording `from` as its import. */
        const importedPack = (
            stateKey: string,
            name: string,
            from: Record<string, unknown>,
            ts?: number,
        ): ReturnType<typeof packEvent> =>
            packEvent(
                MINE,
                stateKey,
                {
                    images: { cat: { url: "mxc://example.org/cat" } },
                    pack: {
                        display_name: name,
                        usage: ["sticker"],
                        [IMPORTED_FROM]: { source: "telegram", name: "cats_by_X", ...from },
                    },
                },
                { ts },
            );

        const setPacks = (...packs: ReturnType<typeof packEvent>[]): void =>
            test.rooms.get(MINE)!.currentState.setStateEvents(packs);

        it("asks whether to update its pack, which Update writes over, named by the pack's own title", async () => {
            setPacks(importedPack("my-cats", "My cats", { import: "imp", part: 1, parts: 1 }));
            const asked = answerWith("update");

            await importStickerZip(test.client, catsZip(12));

            expect(Modal.createDialog).toHaveBeenCalledWith(QuestionDialog, expect.anything());
            expect(asked()).toMatchObject({
                title: "Update My cats?",
                ariaLabel: "Update My cats?",
                description:
                    "You imported this pack from Telegram before. Update replaces its stickers with the 12 in this zip. Stickers you already sent stay in their chats.",
                button: "Update",
            });
            expect(reviewed()).toEqual([["Cats", 12, { roomId: MINE, stateKey: "my-cats" }]]);
            expect(recorded()).toEqual([["imp", 1, 1]]);
            expect(deleted()).toEqual([]);
        });

        it("imports it as another pack, a new import, on Import as new", async () => {
            setPacks(importedPack("my-cats", "My cats", { import: "imp", part: 1, parts: 1 }));
            answerWith("new");

            await importStickerZip(test.client, catsZip(1));

            expect(reviewed()).toEqual([["Cats", 1, undefined]]);
            const [[id]] = recorded();
            expect(id).toEqual(expect.any(String));
            expect(id).not.toBe("imp");
        });

        it("imports nothing on Cancel", async () => {
            setPacks(importedPack("my-cats", "My cats", { import: "imp", part: 1, parts: 1 }));
            answerWith("cancel");

            await importStickerZip(test.client, catsZip(1));

            expect(openImportEditor).not.toHaveBeenCalled();
        });

        it("updates a split set's parts in their order, creating those past them in the same import", async () => {
            setPacks(
                importedPack("second", "Cats (2)", { import: "imp", part: 2, parts: 2 }),
                importedPack("first", "Cats (1)", { import: "imp", part: 1, parts: 2 }),
            );
            const asked = answerWith("update");

            await importStickerZip(test.client, catsZip(250));

            // A split set is asked about by the set's title
            expect(asked()).toMatchObject({ title: "Update Cats?" });
            expect(reviewed()).toEqual([
                ["Cats (1)", 120, { roomId: MINE, stateKey: "first" }],
                ["Cats (2)", 120, { roomId: MINE, stateKey: "second" }],
                ["Cats (3)", 10, undefined],
            ]);
            expect(recorded()).toEqual([
                ["imp", 1, 3],
                ["imp", 2, 3],
                ["imp", 3, 3],
            ]);
            expect(deleted()).toEqual([]);
        });

        describe("that now fills fewer packs", () => {
            beforeEach(() => {
                setPacks(
                    importedPack("first", "Cats (1)", { import: "imp", part: 1, parts: 2 }),
                    importedPack("second", "Cats (2)", { import: "imp", part: 2, parts: 2 }),
                    // Another import of the set, a pack recorded without an import ID and one the user made, all
                    // named as the import's parts are
                    importedPack("as-new", "Cats (2)", { import: "other", part: 1, parts: 1 }, 1),
                    importedPack("recorded-before", "Cats (2)", {}, 2),
                    packEvent(MINE, "made", {
                        images: { cat: { url: "mxc://example.org/cat" } },
                        pack: { display_name: "Cats (2)", usage: ["sticker"] },
                    }),
                );
            });

            it("says Update deletes the import's parts the set no longer needs, and deletes them once saved", async () => {
                const asked = answerWith("update");

                await importStickerZip(test.client, catsZip(12));

                expect(asked()).toMatchObject({
                    title: "Update Cats?",
                    description:
                        "You imported this pack from Telegram before. Update replaces its stickers with the 12 in this zip. Stickers you already sent stay in their chats. Cats (2) is no longer part of the set and will be deleted.",
                });
                expect(reviewed()).toEqual([["Cats", 12, { roomId: MINE, stateKey: "first" }]]);
                expect(recorded()).toEqual([["imp", 1, 1]]);
                expect(deleted()).toEqual(["second"]);
                expect(test.client.sendStateEvent).toHaveBeenCalledWith(MINE, "im.ponies.room_emotes", {}, "second");
                expect(toasts()).toEqual([]);
            });

            it("deletes nothing when the update isn't saved", async () => {
                answerWith("update");
                vi.mocked(openImportEditor).mockResolvedValueOnce(false);

                await importStickerZip(test.client, catsZip(12));

                expect(deleted()).toEqual([]);
            });

            it("deletes nothing on Import as new", async () => {
                answerWith("new");

                await importStickerZip(test.client, catsZip(12));

                expect(reviewed()).toEqual([["Cats", 12, undefined]]);
                expect(deleted()).toEqual([]);
            });

            it("names every part it deletes", async () => {
                setPacks(
                    importedPack("first", "Cats (1)", { import: "imp", part: 1, parts: 3 }),
                    importedPack("second", "Cats (2)", { import: "imp", part: 2, parts: 3 }),
                    importedPack("third", "Cats (3)", { import: "imp", part: 3, parts: 3 }),
                );
                const asked = answerWith("update");

                await importStickerZip(test.client, catsZip(12));

                expect(asked().description).toMatch(
                    / Cats \(2\) and Cats \(3\) are no longer part of the set and will be deleted\.$/,
                );
                expect(deleted()).toEqual(["second", "third"]);
            });

            it("says when a part couldn't be deleted", async () => {
                answerWith("update");
                vi.mocked(test.client.sendStateEvent).mockRejectedValue(new Error("offline"));

                await importStickerZip(test.client, catsZip(12));

                expect(toasts()).toEqual(["Couldn't remove the pack"]);
            });
        });

        it("updates the import written last, of two imports of the set", async () => {
            setPacks(
                importedPack("older", "Cats", { import: "older", part: 1, parts: 1 }, 100),
                importedPack("newer", "Cats", { import: "newer", part: 1, parts: 1 }, 200),
            );
            answerWith("update");

            await importStickerZip(test.client, catsZip(12));

            expect(reviewed()).toEqual([["Cats", 12, { roomId: MINE, stateKey: "newer" }]]);
            expect(recorded()).toEqual([["newer", 1, 1]]);
        });

        it("updates a pack recorded without an import ID on its own, giving it one, and deletes nothing", async () => {
            setPacks(importedPack("legacy-1", "Cats (1)", {}, 100), importedPack("legacy-2", "Cats (2)", {}, 200));
            answerWith("update");

            await importStickerZip(test.client, catsZip(12));

            expect(reviewed()).toEqual([["Cats", 12, { roomId: MINE, stateKey: "legacy-2" }]]);
            expect(recorded()).toEqual([[expect.any(String), 1, 1]]);
            expect(deleted()).toEqual([]);
        });
    });
});
