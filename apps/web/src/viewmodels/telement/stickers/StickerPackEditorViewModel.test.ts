/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventType } from "matrix-js-sdk/src/matrix";

import Modal from "../../../Modal";
import { ImagePackStore } from "../../../telement/stickers/ImagePackStore";
import { ImagePackRoomType } from "../../../telement/stickers/imagePackRoom";
import {
    type ImagePackContent,
    ImagePackEventType,
    ImagePackRoomsEventType,
} from "../../../telement/stickers/imagePackEvents";
import {
    MAX_STICKERS_PER_PACK,
    PackPermissionError,
    PackTooLargeError,
} from "../../../telement/stickers/ImagePackWriter";
import type { ZipSticker } from "../../../telement/stickers/parseStickerZip";
import { preparePackIcon, prepareStickerImage } from "../../../telement/stickers/prepareStickerImage";
import { StickerImageErrorReason, StickerImageError } from "../../../telement/stickers/stickerImageError";
import { showShortToast } from "../../../telement/toast/showShortToast";
import { uploadStickerImage } from "../../../telement/stickers/uploadStickerImage";
import {
    makeRoom,
    ME,
    packEvent,
    persistAccountData,
    setAccountData,
    setUpStickerTestClient,
    stateEvent,
    type StickerTestClient,
    updateRoomState,
} from "../../../telement/stickers/__mocks__/stickerTestClient";
import { StickerPackEditorViewModel, type StickerPackEditorViewModelProps } from "./StickerPackEditorViewModel";

vi.mock("../../../telement/stickers/prepareStickerImage", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    prepareStickerImage: vi.fn(async (file: Blob) => ({
        file,
        width: 512,
        height: 512,
        animated: false,
    })),
    preparePackIcon: vi.fn(async (file: Blob) => new Blob([file], { type: "image/webp" })),
}));
vi.mock("../../../telement/stickers/uploadStickerImage", () => ({ uploadStickerImage: vi.fn() }));
vi.mock("../../../telement/toast/showShortToast");

const MINE = "!mine:example.org";
const HIKES = "!hikes:example.org";

const image = (code: string, emoji: string, order: number): object => ({
    "url": `mxc://example.org/${code}`,
    "body": emoji,
    "info": { "w": 256, "h": 256, "dev.hloth.telement.emoji": [emoji] },
    "fi.mau.msc4389.order": order,
});

const MOODS = {
    images: { grinning: image("grinning", "😀", 0), joy: image("joy", "😂", 1), sob: image("sob", "😭", 2) },
    pack: { display_name: "Work moods", usage: ["sticker"] },
};

const png = (name: string): File => new File([name], `${name}.png`, { type: "image/png" });

/** The user's membership of a room and the power levels, at `level` with `state_default` 50 unless 100. */
const member = (roomId: string, level: number, events: Record<string, number> = {}) => [
    stateEvent(roomId, EventType.RoomMember, ME, { membership: "join" }),
    stateEvent(roomId, EventType.RoomPowerLevels, "", { users: { [ME]: level }, state_default: level, events }),
];

describe("StickerPackEditorViewModel", () => {
    let test: StickerTestClient;
    let vm: StickerPackEditorViewModel;
    const onFinished = vi.fn();
    let uploads: Array<{ resolve: (value: { url: string; info: object }) => void; reject: (e: unknown) => void }>;

    const createVm = (props: Partial<StickerPackEditorViewModelProps> = {}): StickerPackEditorViewModel => {
        vm = new StickerPackEditorViewModel({ client: test.client, onFinished, ...props });
        return vm;
    };

    const editMoods = (): StickerPackEditorViewModel => createVm({ target: { roomId: MINE, stateKey: "moods" } });

    const toasts = (): string[] => vi.mocked(showShortToast).mock.calls.map(([text]) => text);

    const sentCall = () =>
        vi.mocked(test.client.sendStateEvent).mock.calls.find(([, type]) => type === ImagePackEventType.Stable)!;

    const sentContent = (): ImagePackContent => sentCall()[2] as ImagePackContent;

    /** The upload of the nth image added, once it has started. */
    const upload = async (index: number) => {
        await vi.waitFor(() => expect(uploads.length).toBeGreaterThan(index));
        return uploads[index];
    };

    const labels = (): string[] => vm.getSnapshot().stickers.map((sticker) => sticker.label);

    /** Holds the icon's uploads until each is answered, with the signal each was given. */
    const holdIconUploads = () => {
        const held: Array<{ resolve: (url: string) => void; reject: (e: unknown) => void; signal?: AbortSignal }> = [];
        vi.mocked(test.client.uploadContent).mockImplementation(
            (_, opts) =>
                new Promise((resolve, reject) =>
                    held.push({
                        resolve: (url) => resolve({ content_uri: url }),
                        reject,
                        signal: opts?.abortController?.signal,
                    }),
                ),
        );
        return held;
    };

    const confirmWith = (answer: boolean) =>
        vi.spyOn(Modal, "createDialog").mockReturnValue({ finished: Promise.resolve([answer]) } as never);

    beforeEach(() => {
        test = setUpStickerTestClient();
        uploads = [];
        vi.mocked(uploadStickerImage).mockImplementation(
            () => new Promise((resolve, reject) => uploads.push({ resolve: resolve as never, reject })),
        );
        persistAccountData(test);
        vi.mocked(test.client.uploadContent).mockResolvedValue({ content_uri: "mxc://example.org/icon" });
        vi.mocked(showShortToast).mockClear();
        globalThis.URL.createObjectURL = vi.fn((blob: Blob) => `blob:${(blob as File).name ?? "icon"}`);
        globalThis.URL.revokeObjectURL = vi.fn();
        makeRoom(test, MINE, {
            type: ImagePackRoomType.Unstable,
            state: [...member(MINE, 100), packEvent(MINE, "moods", MOODS)],
        });
        setAccountData(test, ImagePackRoomsEventType.Stable, { rooms: { [MINE]: { moods: {} } } });
    });

    afterEach(() => {
        vm?.dispose();
        ImagePackStore.of(test.client).destroy();
        vi.restoreAllMocks();
        onFinished.mockReset();
    });

    it("opens on a pack with its name, icon, stickers with their emoji, and how many it has", () => {
        editMoods();

        expect(vm.getSnapshot()).toMatchObject({
            name: "Work moods",
            canDelete: true,
            canAdd: true,
            canSave: true,
            maxEmoji: 20,
            note: {
                text: "3 of 120 stickers. Drop images or animations here, or drag a sticker to move it.",
                kind: "default",
            },
        });
        expect(labels()).toEqual(["😀", "😂", "😭"]);
        expect(vm.getSnapshot().stickers[0]).toMatchObject({ id: "grinning", emoji: ["😀"], status: "ready" });
        // Without an icon of its own, the pack shows its first sticker
        expect(vm.getSnapshot().iconSrc).toBe(vm.getSnapshot().stickers[0].src);
    });

    it("closes at once on Done when nothing changed, writing nothing", () => {
        editMoods().save();

        expect(onFinished).toHaveBeenCalled();
        expect(test.client.sendStateEvent).not.toHaveBeenCalled();
    });

    it("saves its changes in one write: name, order, emoji, removed and added stickers", async () => {
        editMoods();

        vm.setName("Office moods");
        vm.moveSticker("sob", 0);
        vm.addEmoji("grinning", "😃");
        vm.addEmoji("grinning", "😃");
        vm.removeEmoji("joy", "😂");
        vm.removeSticker("joy");
        vm.addFiles([png("sleepy")]);
        expect(vm.getSnapshot().canSave).toBe(false);
        (await upload(0)).resolve({ url: "mxc://example.org/sleepy", info: { w: 256, h: 256 } });
        await vi.waitFor(() => expect(vm.getSnapshot().stickers.at(-1)!.status).toBe("ready"));
        vm.addEmoji("new-0", "😴");
        expect(vm.getSnapshot().canSave).toBe(true);

        vm.save();

        await vi.waitFor(() => expect(onFinished).toHaveBeenCalled());
        const content = sentContent();
        expect(content.pack!.display_name).toBe("Office moods");
        expect(Object.keys(content.images!).sort()).toEqual(["grinning", "sleeping", "sob"]);
        expect(content.images!.sob["fi.mau.msc4389.order"]).toBe(0);
        expect(content.images!.grinning).toMatchObject({
            "body": "😀",
            "info": { "dev.hloth.telement.emoji": ["😀", "😃"] },
            "fi.mau.msc4389.order": 1,
        });
        expect(content.images!.sleeping).toMatchObject({ url: "mxc://example.org/sleepy", body: "😴" });
        // One pack write, under both names
        expect(vi.mocked(test.client.sendStateEvent).mock.calls.map(([, type]) => type)).toEqual([
            ImagePackEventType.Stable,
            ImagePackEventType.Unstable,
        ]);
    });

    it("applies its changes to the pack as another device left it meanwhile", async () => {
        editMoods();
        updateRoomState(test, test.client.getRoom(MINE)!, [
            packEvent(MINE, "moods", { ...MOODS, images: { ...MOODS.images, cat: image("cat", "🐱", 3) } }),
        ]);

        vm.removeSticker("sob");
        vm.save();

        await vi.waitFor(() => expect(onFinished).toHaveBeenCalled());
        expect(Object.keys(sentContent().images!).sort()).toEqual(["cat", "grinning", "joy"]);
    });

    it("shows an upload's progress and the image picked, then the sticker", async () => {
        editMoods();
        let progress: ((progress: { loaded: number; total: number }) => void) | undefined;
        vi.mocked(uploadStickerImage).mockImplementationOnce((_client, _prepared, options) => {
            progress = options?.progressHandler;
            return new Promise((resolve) => uploads.push({ resolve: resolve as never, reject: () => {} }));
        });

        vm.addFiles([png("cat")]);
        expect(vm.getSnapshot().stickers[3]).toMatchObject({ id: "new-0", status: "uploading", src: "blob:cat.png" });
        await vi.waitFor(() => expect(progress).toBeDefined());
        progress!({ loaded: 30, total: 120 });
        expect(vm.getSnapshot().stickers[3].progress).toBe(0.25);
        expect(vm.getSnapshot().canSave).toBe(false);

        (await upload(0)).resolve({ url: "mxc://example.org/cat", info: {} });
        await vi.waitFor(() => expect(vm.getSnapshot().stickers[3].status).toBe("ready"));
        expect(vm.getSnapshot().stickers[3].src).toBe("blob:cat.png");
    });

    it("shows a video added by hand as a video with its still, and sends it to be uploaded as it is", async () => {
        editMoods();
        const clip = new File(["clip"], "clip.webm", { type: "video/webm" });
        vi.mocked(prepareStickerImage).mockResolvedValueOnce({
            file: clip,
            width: 512,
            height: 512,
            animated: true,
            still: { file: new File(["s"], "clip-still.webp"), width: 256, height: 256 },
        });

        vm.addFiles([clip]);

        await vi.waitFor(() =>
            expect(vm.getSnapshot().stickers[3]).toMatchObject({
                src: "blob:clip.webm",
                stillSrc: "blob:clip-still.webp",
                video: true,
            }),
        );
        // The video kept as it was picked isn't loaded again
        expect(vi.mocked(URL.createObjectURL).mock.calls.filter(([blob]) => blob === clip)).toHaveLength(1);
        expect(prepareStickerImage).toHaveBeenCalledWith(clip, { signal: expect.any(AbortSignal) });
        expect(vi.mocked(uploadStickerImage).mock.calls[0][1]).toMatchObject({ file: clip, animated: true });
    });

    it("shows an animation added by hand only once it is converted, as the browser can't show its file", async () => {
        editMoods();
        let converted: (value: Awaited<ReturnType<typeof prepareStickerImage>>) => void = () => {};
        vi.mocked(prepareStickerImage).mockReturnValueOnce(new Promise((resolve) => (converted = resolve)));

        vm.addFiles([new File(["lottie"], "dance.tgs")]);

        expect(vm.getSnapshot().stickers[3]).toMatchObject({ src: "", status: "uploading" });
        converted({
            file: new File(["webm"], "dance.webm", { type: "video/webm" }),
            width: 512,
            height: 512,
            animated: true,
            still: { file: new File(["s"], "dance-still.webp"), width: 256, height: 256 },
        });
        await vi.waitFor(() =>
            expect(vm.getSnapshot().stickers[3]).toMatchObject({ src: "blob:dance.webm", video: true }),
        );
    });

    it("says why an image couldn't become a sticker, shortened for its tile, and drops it when asked", async () => {
        editMoods();
        vi.mocked(prepareStickerImage).mockRejectedValueOnce(
            new StickerImageError(StickerImageErrorReason.UnsupportedType),
        );

        vm.addFiles([png("photo"), png("cat")]);
        await vi.waitFor(() =>
            expect(vm.getSnapshot().stickers[3]).toMatchObject({
                status: "failed",
                error: "Unsupported file",
                errorDescription: "Not a PNG, WebP, GIF, WebM or TGS file",
            }),
        );
        await vi.waitFor(() => expect(uploads).toHaveLength(1));
        (await upload(0)).reject(new Error("network"));
        await vi.waitFor(() =>
            expect(vm.getSnapshot().stickers[4]).toMatchObject({
                status: "failed",
                error: "Couldn't upload",
                errorDescription: undefined,
            }),
        );
        // Failed images don't count, and don't stop Done
        expect(vm.getSnapshot().canSave).toBe(true);

        vm.removeSticker("new-0");
        expect(vm.getSnapshot().stickers.map((sticker) => sticker.id)).toEqual(["grinning", "joy", "sob", "new-1"]);
    });

    it.each([
        [StickerImageErrorReason.VideoUnreadable, "This video can't be played"],
        [StickerImageErrorReason.VideoTooLarge, "Too large: video stickers can be 512 KB at most"],
        [StickerImageErrorReason.VideoTooBig, "Too big: video stickers can be 512px at most"],
        [StickerImageErrorReason.VideoTooLong, "Too long: video stickers can be 3 seconds at most"],
        [StickerImageErrorReason.Unconvertible, "This animation can't be converted"],
        [StickerImageErrorReason.NoEncoder, "This browser can't convert animated stickers"],
    ])("says why a video or an animation couldn't become a sticker: %s", async (reason, text) => {
        editMoods();
        vi.mocked(prepareStickerImage).mockRejectedValueOnce(new StickerImageError(reason));

        vm.addFiles([new File(["clip"], "clip.webm", { type: "video/webm" })]);

        await vi.waitFor(() =>
            expect(vm.getSnapshot().stickers[3]).toMatchObject({
                status: "failed",
                error: text,
                errorDescription: undefined,
            }),
        );
    });

    it("won't save until every sticker has an emoji, marking those without and saying so", async () => {
        editMoods();
        vm.addFiles([png("hedgehog")]);
        expect(vm.getSnapshot().stickers[3].needsEmoji).toBe(false);
        expect(vm.getSnapshot().note.text).toBe(
            "4 of 120 stickers. Drop images or animations here, or drag a sticker to move it.",
        );

        (await upload(0)).resolve({ url: "mxc://example.org/hedgehog", info: {} });
        await vi.waitFor(() => expect(vm.getSnapshot().stickers[3].status).toBe("ready"));
        expect(vm.getSnapshot()).toMatchObject({
            canSave: false,
            note: { text: "Give every sticker an emoji to save the pack.", kind: "default" },
        });
        expect(vm.getSnapshot().stickers.map((sticker) => sticker.needsEmoji)).toEqual([false, false, false, true]);
        vm.save();
        expect(test.client.sendStateEvent).not.toHaveBeenCalled();

        vm.addEmoji("new-0", "🦔");
        expect(vm.getSnapshot().canSave).toBe(true);
        expect(vm.getSnapshot().stickers[3].needsEmoji).toBe(false);

        vm.removeEmoji("joy", "😂");
        expect(vm.getSnapshot().canSave).toBe(false);
        expect(vm.getSnapshot().stickers[1].needsEmoji).toBe(true);
    });

    it("won't save a pack the user emptied, which deleting is for", () => {
        editMoods();

        for (const { id } of vm.getSnapshot().stickers) vm.removeSticker(id);

        expect(vm.getSnapshot()).toMatchObject({ stickers: [], canDelete: true, canSave: false });
    });

    it("gives a sticker 20 emoji at most", () => {
        editMoods();
        const many = [..."😀😃😄😁😆😅🤣😂🙂🙃😉😊😇🥰😍🤩😘😗😚😙🥲"];

        for (const emoji of many) vm.addEmoji("joy", emoji);

        expect(vm.getSnapshot().stickers[1].emoji).toHaveLength(20);
    });

    it("takes no more stickers than a pack may hold", () => {
        createVm();

        vm.addFiles(Array.from({ length: MAX_STICKERS_PER_PACK + 5 }, (_, index) => png(`s${index}`)));

        expect(vm.getSnapshot().stickers).toHaveLength(MAX_STICKERS_PER_PACK);
        expect(vm.getSnapshot()).toMatchObject({
            canAdd: false,
            note: { text: "120 of 120 stickers", kind: "default" },
        });
    });

    it("says when the pack would be too large to save, and won't save it", async () => {
        editMoods();
        vm.addFiles([png("huge")]);
        (await upload(0)).resolve({
            url: "mxc://example.org/huge",
            info: { "org.example.padding": "x".repeat(60_000) } as object,
        });

        await vi.waitFor(() =>
            expect(vm.getSnapshot().note).toEqual({
                text: "The pack is too large to save. Remove some stickers.",
                kind: "critical",
            }),
        );
        expect(vm.getSnapshot().canSave).toBe(false);
    });

    it("warns when the pack is nearly full", async () => {
        editMoods();
        vm.addFiles([png("big")]);
        (await upload(0)).resolve({
            url: "mxc://example.org/big",
            info: { "org.example.padding": "x".repeat(55_000) } as object,
        });

        await vi.waitFor(() => expect(vm.getSnapshot().stickers[3].status).toBe("ready"));
        vm.addEmoji("new-0", "🐘");

        expect(vm.getSnapshot().note.text).toBe("4 stickers. The pack is nearly full, with room for only a few more.");
        expect(vm.getSnapshot().canSave).toBe(true);
    });

    it("changes the pack's icon to an image picked, made small and uploaded", async () => {
        editMoods();

        vm.setName("Work moods!");
        vm.changeIcon(png("icon"));
        // Done waits for the icon, which the pack would otherwise be saved without
        expect(vm.getSnapshot()).toMatchObject({ iconBusy: true, canSave: false });

        await vi.waitFor(() => expect(vm.getSnapshot().iconBusy).toBe(false));
        expect(vm.getSnapshot().canSave).toBe(true);
        expect(preparePackIcon).toHaveBeenCalled();
        expect(test.client.uploadContent).toHaveBeenCalledWith(expect.any(Blob), {
            type: "image/webp",
            includeFilename: false,
            abortController: expect.any(AbortController),
        });
        expect(vm.getSnapshot().iconSrc).toMatch(/^blob:/);
        vm.save();
        await vi.waitFor(() => expect(onFinished).toHaveBeenCalledWith(true));
        expect(sentContent().pack!.avatar_url).toBe("mxc://example.org/icon");
    });

    it("keeps the icon picked last, stopping the upload of one picked before", async () => {
        const held = holdIconUploads();
        editMoods();

        vm.changeIcon(png("first"));
        await vi.waitFor(() => expect(held).toHaveLength(1));
        vm.changeIcon(png("second"));
        await vi.waitFor(() => expect(held).toHaveLength(2));

        expect(held[0].signal?.aborted).toBe(true);
        held[0].reject(new DOMException("Aborted", "AbortError"));
        held[0].resolve("mxc://example.org/first");
        await new Promise((resolve) => setTimeout(resolve));
        expect(vm.getSnapshot()).toMatchObject({ iconBusy: true, hasOwnIcon: false });

        held[1].resolve("mxc://example.org/second");
        await vi.waitFor(() => expect(vm.getSnapshot().iconBusy).toBe(false));
        expect(toasts()).toEqual([]);
        vm.save();
        await vi.waitFor(() => expect(onFinished).toHaveBeenCalledWith(true));
        expect(sentContent().pack!.avatar_url).toBe("mxc://example.org/second");
    });

    it("goes back to the first sticker, dropping the pack's own icon on Done", async () => {
        makeRoom(test, MINE, {
            type: ImagePackRoomType.Unstable,
            state: [
                ...member(MINE, 100),
                packEvent(MINE, "moods", { ...MOODS, pack: { ...MOODS.pack, avatar_url: "mxc://example.org/smile" } }),
            ],
        });
        editMoods();
        expect(vm.getSnapshot().hasOwnIcon).toBe(true);
        expect(vm.getSnapshot().iconSrc).not.toBe(vm.getSnapshot().stickers[0].src);

        vm.resetIcon();

        expect(vm.getSnapshot().hasOwnIcon).toBe(false);
        expect(vm.getSnapshot().iconSrc).toBe(vm.getSnapshot().stickers[0].src);
        vm.save();
        await vi.waitFor(() => expect(onFinished).toHaveBeenCalled());
        expect(sentContent().pack).toEqual({ display_name: "Work moods", usage: ["sticker"] });
    });

    it("drops an icon picked in the editor as well, and asks nothing on closing once back to how it was", async () => {
        editMoods();
        expect(vm.getSnapshot().hasOwnIcon).toBe(false);
        vm.changeIcon(png("icon"));
        await vi.waitFor(() => expect(vm.getSnapshot().hasOwnIcon).toBe(true));

        vm.resetIcon();

        expect(vm.getSnapshot().iconSrc).toBe(vm.getSnapshot().stickers[0].src);
        expect(await vm.confirmClose()).toBe(true);
    });

    describe("a new pack", () => {
        it("needs a sticker and a name before Done saves it", async () => {
            createVm();
            expect(vm.getSnapshot()).toMatchObject({
                name: "",
                canDelete: false,
                canSave: false,
                note: { text: "Add PNG, WebP, GIF, WebM or TGS files, or drop them here." },
            });

            vm.addFiles([png("cat")]);
            vm.addEmoji("new-0", "🐱");
            (await upload(0)).resolve({ url: "mxc://example.org/cat", info: {} });
            await vi.waitFor(() => expect(vm.getSnapshot().note.text).toBe("Name the pack to save it."));
            expect(vm.getSnapshot().canSave).toBe(false);

            vm.setName("Cats");
            expect(vm.getSnapshot().canSave).toBe(true);
        });

        it("is created in the user's pack room, enabled, with its stickers, and said so", async () => {
            createVm();
            vm.setName("Cats");
            vm.addFiles([png("cat")]);
            (await upload(0)).resolve({ url: "mxc://example.org/cat", info: { w: 256, h: 256 } });
            await vi.waitFor(() => expect(vm.getSnapshot().stickers[0].status).toBe("ready"));
            vm.addEmoji("new-0", "🐱");
            expect(vm.getSnapshot().canSave).toBe(true);

            vm.save();

            await vi.waitFor(() => expect(onFinished).toHaveBeenCalled());
            const [roomId, , content, stateKey] = vi.mocked(test.client.sendStateEvent).mock.calls[0];
            expect(roomId).toBe(MINE);
            expect(content).toMatchObject({
                images: { cat: { url: "mxc://example.org/cat", body: "🐱" } },
                pack: { display_name: "Cats", usage: ["sticker"] },
            });
            expect(ImagePackStore.of(test.client).isPackEnabled(MINE, stateKey!)).toBe(true);
            expect(toasts()).toEqual(["Cats has been added to your stickers."]);
        });

        describe("from an imported set's draft", () => {
            const source = { source: "telegram", name: "Cats_by_x" };
            const zipSticker = (name: string, emoji: string[]): ZipSticker => ({
                blob: new File([name], `${name}.webp`, { type: "image/webp" }),
                emoji,
                kind: "still",
                width: 512,
                height: 512,
            });
            const draft = (stickers = [zipSticker("cat", ["🐱"]), zipSticker("dog", [])]) => ({
                name: "Cats",
                icon: new File(["set-icon"], "set-icon.webp", { type: "image/webp" }),
                stickers,
                meta: { "dev.hloth.telement.imported_from": source },
            });
            const statuses = () =>
                vm.getSnapshot().stickers.map(({ id, status, emoji }) => [id, status, emoji.join("")]);

            it("opens at once with its name, icon and stickers, which upload in place", async () => {
                createVm({ draft: draft() });

                expect(vm.getSnapshot()).toMatchObject({
                    name: "Cats",
                    iconSrc: "blob:set-icon.webp",
                    iconBusy: true,
                    canDelete: false,
                    canSave: false,
                });
                expect(statuses()).toEqual([
                    ["new-0", "uploading", "🐱"],
                    ["new-1", "uploading", ""],
                ]);
                expect(vm.getSnapshot().stickers.map((sticker) => sticker.src)).toEqual([
                    "blob:cat.webp",
                    "blob:dog.webp",
                ]);
                // Imported stickers keep their own size
                await vi.waitFor(() => expect(prepareStickerImage).toHaveBeenCalledTimes(2));
                expect(
                    vi.mocked(prepareStickerImage).mock.calls.map(([file, options]) => [(file as File).name, options]),
                ).toEqual([
                    ["cat.webp", { upscale: false, signal: expect.any(AbortSignal) }],
                    ["dog.webp", { upscale: false, signal: expect.any(AbortSignal) }],
                ]);

                (await upload(0)).resolve({ url: "mxc://example.org/cat", info: { w: 256, h: 256 } });
                (await upload(1)).resolve({ url: "mxc://example.org/dog", info: { w: 256, h: 256 } });
                await vi.waitFor(() =>
                    expect(statuses()).toEqual([
                        ["new-0", "ready", "🐱"],
                        ["new-1", "ready", ""],
                    ]),
                );
                expect(vm.getSnapshot()).toMatchObject({
                    iconBusy: false,
                    hasOwnIcon: true,
                    canSave: false,
                    note: { text: "Give every sticker an emoji to save the pack." },
                });
                expect(vm.getSnapshot().stickers[1].needsEmoji).toBe(true);
            });

            it("saves it with its source once every sticker has uploaded and has an emoji", async () => {
                createVm({ draft: draft() });
                (await upload(0)).resolve({ url: "mxc://example.org/cat", info: { w: 256, h: 256 } });
                (await upload(1)).resolve({ url: "mxc://example.org/dog", info: { w: 256, h: 192 } });
                await vi.waitFor(() => expect(vm.getSnapshot().stickers[1].status).toBe("ready"));
                await vi.waitFor(() => expect(vm.getSnapshot().iconBusy).toBe(false));

                vm.addEmoji("new-1", "🐶");
                expect(vm.getSnapshot().canSave).toBe(true);
                vm.save();

                await vi.waitFor(() => expect(onFinished).toHaveBeenCalledWith(true));
                const [roomId, , content, stateKey] = vi.mocked(test.client.sendStateEvent).mock.calls[0];
                expect(roomId).toBe(MINE);
                expect(content).toMatchObject({
                    images: {
                        cat: { url: "mxc://example.org/cat", body: "🐱" },
                        dog: { url: "mxc://example.org/dog", body: "🐶" },
                    },
                    pack: {
                        "display_name": "Cats",
                        "avatar_url": "mxc://example.org/icon",
                        "dev.hloth.telement.imported_from": source,
                    },
                });
                expect(ImagePackStore.of(test.client).isPackEnabled(MINE, stateKey!)).toBe(true);
                expect(toasts()).toEqual(["Cats has been added to your stickers."]);
            });

            it("writes an update over the pack it replaces, keeping its place, and says so", async () => {
                createVm({
                    draft: { ...draft([zipSticker("cat", ["🐱"])]), replaces: { roomId: MINE, stateKey: "moods" } },
                });
                (await upload(0)).resolve({ url: "mxc://example.org/cat", info: { w: 256, h: 256 } });
                await vi.waitFor(() => expect(vm.getSnapshot().canSave).toBe(true));

                vm.save();

                await vi.waitFor(() => expect(onFinished).toHaveBeenCalledWith(true));
                const [roomId, , content, stateKey] = sentCall();
                expect([roomId, stateKey]).toEqual([MINE, "moods"]);
                expect(content).toEqual({
                    images: { cat: expect.objectContaining({ url: "mxc://example.org/cat", body: "🐱" }) },
                    pack: {
                        "display_name": "Cats",
                        "avatar_url": "mxc://example.org/icon",
                        "usage": ["sticker"],
                        "dev.hloth.telement.imported_from": source,
                    },
                });
                expect(toasts()).toEqual(["Cats has been updated."]);
            });

            it("uploads three stickers at once, and skips one taken out while it waited", async () => {
                createVm({ draft: draft(["a", "b", "c", "d", "e"].map((name) => zipSticker(name, ["🐱"]))) });
                await vi.waitFor(() => expect(uploads).toHaveLength(3));

                vm.removeSticker("new-3");
                (await upload(0)).resolve({ url: "mxc://example.org/a", info: {} });

                await vi.waitFor(() => expect(uploads).toHaveLength(4));
                expect(vi.mocked(prepareStickerImage).mock.calls.map(([file]) => (file as File).name)).toEqual([
                    "a.webp",
                    "b.webp",
                    "c.webp",
                    "e.webp",
                ]);
                expect(statuses().map(([id, status]) => [id, status])).toEqual([
                    ["new-0", "ready"],
                    ["new-1", "uploading"],
                    ["new-2", "uploading"],
                    ["new-4", "uploading"],
                ]);
            });

            it("shows a sticker that couldn't be uploaded as failed, and goes back to the first sticker without the icon", async () => {
                vi.mocked(preparePackIcon).mockRejectedValueOnce(
                    new StickerImageError(StickerImageErrorReason.Undecodable),
                );
                vi.mocked(prepareStickerImage).mockRejectedValueOnce(
                    new StickerImageError(StickerImageErrorReason.Undecodable),
                );
                createVm({ draft: draft() });

                await vi.waitFor(() =>
                    expect(vm.getSnapshot().stickers[0]).toMatchObject({
                        status: "failed",
                        error: "This image can't be read",
                    }),
                );
                await vi.waitFor(() => expect(vm.getSnapshot().iconBusy).toBe(false));
                expect(vm.getSnapshot()).toMatchObject({ hasOwnIcon: false, iconSrc: "blob:dog.webp" });
                // Said by the stickers' tiles, not by a toast
                expect(toasts()).toEqual([]);
            });

            it.each([
                [12, "12 stickers couldn't be read and were left out."],
                [1, "1 sticker couldn't be read and was left out."],
                [0, undefined],
                [undefined, undefined],
            ])("notes the stickers the zip held that couldn't be read, %j", (skipped, notice) => {
                createVm({ draft: { ...draft(), skipped } });

                expect(vm.getSnapshot().notice).toBe(notice);
            });

            it("shows a video sticker as a video at once, and an animated one once converted", async () => {
                const video: ZipSticker = {
                    ...zipSticker("clip", ["🎬"]),
                    kind: "video",
                    blob: new File(["clip"], "clip.webm", { type: "video/webm" }),
                };
                const animated: ZipSticker = {
                    ...zipSticker("dance", ["💃"]),
                    kind: "animated",
                    blob: new File(["dance"], "dance.tgs", { type: "application/x-tgsticker" }),
                };
                let converted: (value: Awaited<ReturnType<typeof prepareStickerImage>>) => void = () => {};
                vi.mocked(prepareStickerImage).mockImplementation(async (file) =>
                    (file as File).name === "dance.tgs"
                        ? new Promise((resolve) => (converted = resolve))
                        : {
                              file,
                              width: 512,
                              height: 512,
                              animated: true,
                              still: { file: new File(["s"], "clip-still.webp"), width: 256, height: 256 },
                          },
                );
                createVm({ draft: { ...draft([video, animated]), icon: undefined } });

                expect(vm.getSnapshot().stickers.map(({ src, stillSrc, video }) => ({ src, stillSrc, video }))).toEqual(
                    [
                        { src: "blob:clip.webm", stillSrc: undefined, video: true },
                        { src: "", stillSrc: undefined, video: undefined },
                    ],
                );
                await vi.waitFor(() => expect(vm.getSnapshot().stickers[0].stillSrc).toBe("blob:clip-still.webp"));
                // The pack shows its first sticker's still, as a video can't be an icon
                expect(vm.getSnapshot().iconSrc).toBe("blob:clip-still.webp");

                converted({
                    file: new File(["webm"], "dance.webm", { type: "video/webm" }),
                    width: 512,
                    height: 512,
                    animated: true,
                    still: { file: new File(["s"], "dance-still.webp"), width: 256, height: 256 },
                });
                await vi.waitFor(() =>
                    expect(vm.getSnapshot().stickers[1]).toMatchObject({
                        src: "blob:dance.webm",
                        stillSrc: "blob:dance-still.webp",
                        video: true,
                        status: "uploading",
                    }),
                );
            });

            it("shows a set's icon that is a video or an animation only once it is made a still", () => {
                createVm({ draft: { ...draft(), icon: new File(["i"], "icon.webm", { type: "video/webm" }) } });

                expect(vm.getSnapshot()).toMatchObject({ iconBusy: true, iconSrc: "blob:cat.webp" });
                expect(preparePackIcon).toHaveBeenCalledWith(expect.objectContaining({ name: "icon.webm" }));
            });

            it("drops the set's icon once a pick that replaced its upload fails", async () => {
                const held = holdIconUploads();
                createVm({ draft: draft() });
                await vi.waitFor(() => expect(held).toHaveLength(1));

                vm.changeIcon(png("icon"));
                await vi.waitFor(() => expect(held).toHaveLength(2));
                held[0].reject(new DOMException("Aborted", "AbortError"));
                held[1].reject(new Error("offline"));

                await vi.waitFor(() => expect(toasts()).toEqual(["Couldn't change the icon"]));
                expect(vm.getSnapshot()).toMatchObject({
                    iconBusy: false,
                    hasOwnIcon: false,
                    iconSrc: "blob:cat.webp",
                });
            });

            it("asks before throwing it away, though nothing was changed", async () => {
                createVm({ draft: draft() });
                const createDialog = confirmWith(false);

                await expect(vm.confirmClose()).resolves.toBe(false);
                expect(createDialog).toHaveBeenCalled();
            });

            it("is left out when editing a pack", () => {
                createVm({ target: { roomId: MINE, stateKey: "moods" }, draft: draft() });

                expect(vm.getSnapshot().name).toBe("Work moods");
                expect(labels()).toEqual(["😀", "😂", "😭"]);
                expect(prepareStickerImage).not.toHaveBeenCalled();
            });
        });

        it("is created in a room for its members, without enabling it", async () => {
            makeRoom(test, HIKES, {
                state: member(HIKES, 50),
            });
            createVm({ target: { roomId: HIKES } });
            vm.setName("Trail days");
            vm.addFiles([png("tent")]);
            vm.addEmoji("new-0", "⛺");
            (await upload(0)).resolve({ url: "mxc://example.org/tent", info: {} });
            await vi.waitFor(() => expect(vm.getSnapshot().canSave).toBe(true));

            vm.save();

            await vi.waitFor(() => expect(onFinished).toHaveBeenCalled());
            expect(vi.mocked(test.client.sendStateEvent).mock.calls[0][0]).toBe(HIKES);
            expect(test.client.setAccountData).not.toHaveBeenCalledWith(
                ImagePackRoomsEventType.Stable,
                expect.objectContaining({ rooms: expect.objectContaining({ [HIKES]: expect.anything() }) }),
            );
            expect(toasts()).toEqual([]);
        });
    });

    it("says when only one copy of a room's pack could be changed", async () => {
        makeRoom(test, HIKES, {
            state: [...member(HIKES, 50, { [ImagePackEventType.Unstable]: 100 }), packEvent(HIKES, "trail", MOODS)],
        });
        createVm({ target: { roomId: HIKES, stateKey: "trail" } });

        vm.setName("Trail days");
        vm.save();

        await vi.waitFor(() => expect(onFinished).toHaveBeenCalled());
        expect(toasts()).toEqual([
            "Saved, but some apps won't see the change: you may change only one of the pack's two copies.",
        ]);
    });

    it.each([
        ["fails", new Error("offline"), "Couldn't save the pack"],
        ["is too large", new PackTooLargeError(70_000), "The pack is too large to save. Remove some stickers."],
        ["isn't allowed", new PackPermissionError(MINE), "You can't change this room's packs"],
    ])("keeps the editor open and says so when saving %s", async (_, error, text) => {
        editMoods();
        vi.mocked(test.client.sendStateEvent).mockRejectedValueOnce(error);

        vm.setName("Office moods");
        vm.save();

        await vi.waitFor(() => expect(toasts()).toEqual([text]));
        expect(onFinished).not.toHaveBeenCalled();
        expect(vm.getSnapshot().busy).toBe(false);
    });

    it("keeps the editor open and says so when deleting fails", async () => {
        confirmWith(true);
        editMoods();
        vi.mocked(test.client.sendStateEvent).mockRejectedValueOnce(new Error("offline"));

        vm.deletePack();

        await vi.waitFor(() => expect(toasts()).toEqual(["Couldn't remove the pack"]));
        expect(onFinished).not.toHaveBeenCalled();
        expect(vm.getSnapshot().busy).toBe(false);
    });

    it("says when the icon couldn't be changed", async () => {
        editMoods();
        vi.mocked(preparePackIcon).mockRejectedValueOnce(new Error("broken"));

        vm.changeIcon(png("icon"));

        await vi.waitFor(() => expect(toasts()).toEqual(["Couldn't change the icon"]));
        expect(vm.getSnapshot()).toMatchObject({ iconBusy: false, hasOwnIcon: false });
    });

    it("deletes the pack once the user confirms, and says so", async () => {
        const createDialog = confirmWith(true);
        editMoods();

        vm.deletePack();

        expect(createDialog).toHaveBeenCalledWith(expect.anything(), {
            title: "Delete Work moods?",
            description:
                "This deletes the pack and its 3 stickers on all your devices. Stickers you already sent stay in their chats.",
            button: "Delete pack",
            danger: true,
        });
        await vi.waitFor(() => expect(onFinished).toHaveBeenCalled());
        expect(sentContent()).toEqual({});
        expect(ImagePackStore.of(test.client).isPackEnabled(MINE, "moods")).toBe(false);
        expect(toasts()).toEqual(["Work moods is no longer in your stickers."]);
    });

    it("says a room's pack goes for everyone in the room", async () => {
        makeRoom(test, HIKES, {
            state: [...member(HIKES, 50), packEvent(HIKES, "trail", MOODS)],
        });
        const createDialog = confirmWith(true);
        createVm({ target: { roomId: HIKES, stateKey: "trail" } });

        vm.deletePack();

        expect(createDialog.mock.lastCall?.[1]).toMatchObject({
            description:
                "This deletes the pack and its 3 stickers for everyone in this room. Stickers already sent stay in their chats.",
        });
        await vi.waitFor(() => expect(toasts()).toEqual(["Work moods has been deleted."]));
    });

    it("asks before throwing changes away, and closes at once without any", async () => {
        editMoods();
        expect(await vm.confirmClose()).toBe(true);

        vm.setName("Office moods");
        const createDialog = confirmWith(false);
        vm.close();
        await new Promise((resolve) => setTimeout(resolve));
        expect(createDialog).toHaveBeenCalledWith(expect.anything(), {
            title: "Discard your changes?",
            description: "Your changes to this pack haven't been saved.",
            button: "Discard",
            danger: true,
        });
        expect(onFinished).not.toHaveBeenCalled();

        confirmWith(true);
        vm.close();
        await vi.waitFor(() => expect(onFinished).toHaveBeenCalledWith(false));
    });

    it("stops uploads, the icon's too, and lets go of the images picked when it closes", async () => {
        const held = holdIconUploads();
        editMoods();
        vm.addFiles([png("cat")]);
        vm.changeIcon(png("icon"));
        await vi.waitFor(() => expect(uploadStickerImage).toHaveBeenCalled());
        await vi.waitFor(() => expect(held).toHaveLength(1));
        const signal = vi.mocked(uploadStickerImage).mock.lastCall?.[2]?.abortController?.signal;

        vm.dispose();

        expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:cat.png");
        expect(signal?.aborted).toBe(true);
        expect(held[0].signal?.aborted).toBe(true);
    });
});
