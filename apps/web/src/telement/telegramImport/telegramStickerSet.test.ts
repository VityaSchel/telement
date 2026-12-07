/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it, vi } from "vitest";

import { fakeTgs, fakeWebm, fakeWebp } from "../stickers/__mocks__/telegramStickersZip";
import type { TelegramFileEntry, TelegramSetEntry } from "./TelegramImportState";
import { telegramStickerSet } from "./telegramStickerSet";

function sticker(id: string, mimetype: string, emoji: string[] = []): TelegramFileEntry {
    return { id, mimetype, size: 10, width: 512, height: 512, emoji, hasThumb: true };
}

function set(stickers: TelegramFileEntry[], extra: Partial<TelegramSetEntry> = {}): TelegramSetEntry {
    return {
        id: "100",
        title: `  Cats${String.fromCodePoint(0x202e)}  at   play `,
        shortName: "CatsAtPlay",
        count: 3,
        masks: false,
        stickers,
        ...extra,
    };
}

describe("telegramStickerSet", () => {
    it("reads a set of the account as the bot's zip would give it", async () => {
        const files: Record<string, Uint8Array> = { "1": fakeWebp("a"), "2": fakeTgs("b"), "3": fakeWebm("c") };
        const take = vi.fn(async (id: string) => (files[id] ? new Blob([files[id] as Uint8Array<ArrayBuffer>]) : null));

        const parsed = await telegramStickerSet(
            set([
                sticker("1", "image/webp", ["😺", "x"]),
                sticker("2", "application/x-tgsticker"),
                { ...sticker("3", "video/webm"), width: undefined, height: undefined },
            ]),
            take,
        );

        expect(parsed).toMatchObject({ title: "Cats at play", name: "CatsAtPlay", stickerType: "regular", skipped: 0 });
        expect(parsed!.stickers.map(({ kind, emoji, width, blob }) => [kind, emoji, width, blob.type])).toEqual([
            ["still", ["😺"], 512, "image/webp"],
            ["animated", [], 512, "application/x-tgsticker"],
            ["video", [], 512, "video/webm"],
        ]);
    });

    it("leaves out stickers that weren't downloaded or aren't what Telegram says, and masks stay masks", async () => {
        const files: Record<string, Uint8Array> = { "1": fakeWebp("a"), "2": fakeWebp("b") };
        const take = async (id: string): Promise<Blob | null> =>
            files[id] ? new Blob([files[id] as Uint8Array<ArrayBuffer>]) : null;

        const parsed = await telegramStickerSet(
            set(
                [
                    sticker("1", "image/webp"),
                    sticker("2", "video/webm"),
                    sticker("3", "image/webp"),
                    sticker("4", "image/png"),
                ],
                { masks: true },
            ),
            take,
        );

        expect(parsed?.stickers).toHaveLength(1);
        expect(parsed?.skipped).toBe(3);
        expect(parsed?.stickerType).toBe("mask");
    });

    it("has nothing to import of a set without readable stickers", async () => {
        expect(await telegramStickerSet(set([sticker("1", "image/webp")]), async () => null)).toBeNull();
        expect(await telegramStickerSet(set([], { stickers: undefined }), async () => null)).toBeNull();
    });
});
