/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";

import { PACK_IMPORT_FIELD } from "./imagePackEvents";
import { uploadImportedSticker } from "./importStickerPack";
import { ImagePackWriter, newPackContent, type NewPack } from "./ImagePackWriter";
import type { ParsedStickerZip, ZipSticker } from "./parseStickerZip";
import { preparePackIcon } from "./prepareStickerImage";
import { saveImportedSet } from "./saveImportedSet";

vi.mock("./importStickerPack", async (original) => ({
    ...(await original<typeof import("./importStickerPack")>()),
    uploadImportedSticker: vi.fn(),
}));
vi.mock("./prepareStickerImage", async (original) => ({
    ...(await original<typeof import("./prepareStickerImage")>()),
    preparePackIcon: vi.fn(),
}));

function sticker(name: string): ZipSticker {
    return { blob: new Blob([name], { type: "image/webp" }), emoji: [name], kind: "still", width: 512, height: 512 };
}

function set(stickers: ZipSticker[], icon?: Blob): ParsedStickerZip {
    return { title: "Cats", name: "Cats", stickerType: "regular", icon, stickers, skipped: 1 };
}

describe("saveImportedSet", () => {
    let client: MatrixClient;
    let createPack: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        client = {
            getDomain: () => "example.org",
            uploadContent: vi.fn(async () => ({ content_uri: "mxc://example.org/icon" })),
        } as unknown as MatrixClient;
        createPack = vi.fn(async (pack: NewPack) => ({
            roomId: "!packs",
            stateKey: "cats",
            content: newPackContent(pack),
        }));
        vi.spyOn(ImagePackWriter, "of").mockReturnValue({ createPack } as unknown as ImagePackWriter);
        vi.mocked(preparePackIcon).mockImplementation(async (blob) => blob);
        vi.mocked(uploadImportedSticker).mockImplementation(async (_client, file) => ({
            url: `mxc://example.org/${await file.text()}`,
            info: { w: 512, h: 512, mimetype: "image/webp" },
        }));
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("uploads the stickers and the icon and writes a new pack in the set's order, leaving out what failed", async () => {
        vi.mocked(uploadImportedSticker).mockImplementation(async (_client, file) => {
            const name = await file.text();
            if (name === "b") throw new Error("upload failed");
            return { url: `mxc://example.org/${name}`, info: { w: 512, h: 512, mimetype: "image/webp" } };
        });
        const onSticker = vi.fn();

        const saved = await saveImportedSet(
            client,
            set([sticker("a"), sticker("b"), sticker("c")], new Blob(["icon"])),
            onSticker,
        );

        expect(saved).toMatchObject({ saved: true, failed: 2 });
        expect(onSticker).toHaveBeenCalledTimes(3);
        expect(createPack).toHaveBeenCalledTimes(1);
        const [pack, roomId] = createPack.mock.calls[0];
        expect(roomId).toBeUndefined();
        expect(pack).toMatchObject({ name: "Cats", avatarUrl: "mxc://example.org/icon" });
        expect(pack.stickers.map((entry: { url: string; emoji: string[] }) => [entry.url, entry.emoji])).toEqual([
            ["mxc://example.org/a", ["a"]],
            ["mxc://example.org/c", ["c"]],
        ]);
        expect(pack.meta).toMatchObject({
            [PACK_IMPORT_FIELD]: expect.objectContaining({ source: "telegram", name: "Cats", part: 1, parts: 1 }),
        });
    });

    it("writes no pack when none of its stickers uploaded, and saves one without its icon when that fails", async () => {
        vi.mocked(uploadImportedSticker).mockRejectedValue(new Error("offline"));
        expect(await saveImportedSet(client, set([sticker("a")]))).toEqual({
            saved: false,
            failed: 2,
            stickers: new Map(),
        });
        expect(createPack).not.toHaveBeenCalled();

        vi.mocked(uploadImportedSticker).mockResolvedValue({ url: "mxc://example.org/a", info: {} });
        vi.mocked(preparePackIcon).mockRejectedValue(new Error("bad icon"));
        expect(await saveImportedSet(client, set([sticker("a")], new Blob(["icon"])))).toMatchObject({
            saved: true,
            failed: 1,
        });
        expect(createPack.mock.calls[0][0].avatarUrl).toBeUndefined();
    });

    it("gives the saved stickers of an account's set by their documents, with their place in the pack", async () => {
        const cat = { ...sticker("🐱"), documentId: "101" };
        const other = { ...sticker("🐶"), documentId: "102" };
        vi.mocked(uploadImportedSticker)
            .mockResolvedValueOnce({ url: "mxc://example.org/cat", info: { w: 512 } })
            .mockRejectedValueOnce(new Error("upload failed"));

        const { stickers } = await saveImportedSet(client, set([cat, other, sticker("🐭")]));

        expect([...stickers.keys()]).toEqual(["101"]);
        expect(stickers.get("101")).toMatchObject({
            url: "mxc://example.org/cat",
            body: "🐱",
            info: { w: 512 },
            source: { room_id: "!packs", state_key: "cats", shortcode: "cat" },
        });
    });

    it("uploads four stickers at once", async () => {
        let inFlight = 0;
        let most = 0;
        vi.mocked(uploadImportedSticker).mockImplementation(async () => {
            most = Math.max(most, ++inFlight);
            await new Promise((resolve) => setTimeout(resolve, 5));
            inFlight--;
            return { url: "mxc://example.org/x", info: {} };
        });
        await saveImportedSet(client, set(Array.from({ length: 10 }, (_, index) => sticker(String(index)))));
        expect(most).toBe(4);
        expect(createPack.mock.calls[0][0].stickers).toHaveLength(10);
    });
});
