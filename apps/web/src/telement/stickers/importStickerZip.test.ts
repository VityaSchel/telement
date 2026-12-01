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
import { fakeWebp, manifestSticker, telegramManifest, telegramStickersZip } from "./__mocks__/telegramStickersZip";
import {
    makeRoom,
    ME,
    packEvent,
    setUpStickerTestClient,
    stateEvent,
    type StickerTestClient,
} from "./__mocks__/stickerTestClient";

vi.mock("./openPackEditor", () => ({ openImportEditor: vi.fn() }));

const MINE = "!mine:example.org";
const IMPORTED_FROM = "dev.hloth.telement.imported_from";

/** A zip of the Cats set from the bot, of `count` still stickers, and an animated and a video one if asked. */
function catsZip(count = 2, { animated = 0, video = 0 } = {}): File {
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
    const files = Object.fromEntries(
        stickers.map(({ file, kind }) => [file as string, kind === "still" ? fakeWebp(file as string) : "media"]),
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
            state: [stateEvent(MINE, EventType.RoomMember, ME, { membership: "join" })],
        });
    });

    afterEach(() => {
        ImagePackStore.of(test.client).destroy();
        vi.restoreAllMocks();
        vi.mocked(openImportEditor).mockReset();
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
            skipped: { animated: 1, video: 1, invalid: 0 },
            replaces: undefined,
        });
        expect(draft.stickers.map((sticker) => sticker.emoji)).toEqual([["😀"], ["👍"]]);
        expect(toasts()).toEqual([]);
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
                "a set of animated stickers only",
                catsZip(0, { animated: 2 }),
                "This set has only animated stickers, which can't be imported yet.",
            ],
            [
                "a set of video stickers only",
                catsZip(0, { video: 1 }),
                "This set has only video stickers, which can't be imported yet.",
            ],
            [
                "a set of animated and video stickers only",
                catsZip(0, { animated: 1, video: 1 }),
                "This set has only animated and video stickers, which can't be imported yet.",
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
        const importedPack = (stateKey: string, name: string): ReturnType<typeof packEvent> =>
            packEvent(MINE, stateKey, {
                images: { cat: { url: "mxc://example.org/cat" } },
                pack: {
                    display_name: name,
                    usage: ["sticker"],
                    [IMPORTED_FROM]: { source: "telegram", name: "cats_by_X" },
                },
            });

        beforeEach(() => {
            test.rooms.get(MINE)!.currentState.setStateEvents([importedPack("my-cats", "My cats")]);
        });

        it("asks whether to update its pack, which Update writes over, named by the pack's own title", async () => {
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
        });

        it("imports it as another pack on Import as new", async () => {
            answerWith("new");

            await importStickerZip(test.client, catsZip(1));

            expect(reviewed()).toEqual([["Cats", 1, undefined]]);
        });

        it("imports nothing on Cancel", async () => {
            answerWith("cancel");

            await importStickerZip(test.client, catsZip(1));

            expect(openImportEditor).not.toHaveBeenCalled();
        });

        it("updates a split set's packs in the order of their names, creating those past them", async () => {
            test.rooms
                .get(MINE)!
                .currentState.setStateEvents([importedPack("cats-2", "Cats (2)"), importedPack("my-cats", "Cats (1)")]);
            const asked = answerWith("update");

            await importStickerZip(test.client, catsZip(250));

            // A split set is asked about by the set's title
            expect(asked()).toMatchObject({ title: "Update Cats?" });
            expect(reviewed()).toEqual([
                ["Cats (1)", 120, { roomId: MINE, stateKey: "my-cats" }],
                ["Cats (2)", 120, { roomId: MINE, stateKey: "cats-2" }],
                ["Cats (3)", 10, undefined],
            ]);
        });
    });
});
