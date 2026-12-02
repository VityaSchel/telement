/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
    MAX_STICKER_ZIP_BYTES,
    MAX_STICKER_ZIP_ENTRIES,
    MAX_STICKER_ZIP_ENTRY_BYTES,
    parseStickerZip,
    StickerZipError,
} from "./parseStickerZip";
import {
    buildZip,
    fakeTgs,
    fakeWebm,
    fakeWebp,
    manifestSticker,
    telegramManifest,
    telegramStickersZip,
} from "./__mocks__/telegramStickersZip";

const problem = (reason: StickerZipError, fields: object = {}): object =>
    expect.objectContaining({ reason, ...fields });

/**
 * A zip made by the telegram-stickers-zip bot's own code (its `stickerzip.Build` and `WriteZip`): the set
 * Telement_fixture, titled `Telement <fixture> & "friends"`, with a still icon, still 512×512 (😀) and 512×384 (👍)
 * stickers, an animated one (🐱, Telement's hand-made test animation) and a video one without emoji (that animation
 * at 512×300, as Telement converts it).
 */
const botFixture = (): Blob =>
    new Blob([
        fs
            .readFileSync(fileURLToPath(import.meta.resolve("../../../test/unit-tests/stickers/Telement_fixture.zip")))
            .slice(),
    ]);

const bytesOf = async (blob: Blob): Promise<number[]> => [...new Uint8Array(await blob.arrayBuffer())];

const zipOf = (...entries: Parameters<typeof buildZip>[0]): Blob => new Blob([buildZip(entries)]);

/** A zip of one still sticker, 001.webp, and the files given, with the manifest's fields changed as given. */
const oneSticker = (fields: Record<string, unknown> = {}, files: Record<string, Uint8Array | string> = {}): Blob =>
    telegramStickersZip(telegramManifest({ stickers: [manifestSticker("001.webp")], ...fields }), {
        "001.webp": fakeWebp("1"),
        ...files,
    });

describe("parseStickerZip", () => {
    it("reads a zip the bot made: the set, its icon and its still, animated and video stickers", async () => {
        const parsed = await parseStickerZip(botFixture());

        expect(parsed).toMatchObject({
            title: 'Telement <fixture> & "friends"',
            name: "Telement_fixture",
            stickerType: "regular",
            skipped: 0,
        });
        expect(parsed.stickers.map(({ blob, ...sticker }) => [blob.type, sticker])).toEqual([
            ["image/webp", { emoji: ["😀"], kind: "still", width: 512, height: 512 }],
            ["application/x-tgsticker", { emoji: ["🐱"], kind: "animated", width: 512, height: 512 }],
            ["video/webm", { emoji: [], kind: "video", width: 512, height: 300 }],
            ["image/webp", { emoji: ["👍"], kind: "still", width: 512, height: 384 }],
        ]);
        expect(parsed.stickers.map((sticker) => sticker.blob.size)).toEqual([4838, 509, 48154, 2004]);
        expect(parsed.icon).toMatchObject({ type: "image/webp", size: 962 });
    });

    it("reads the manifest of the bot's golden test byte for byte, a custom emoji set without an icon", async () => {
        // From TestManifestFormat in the bot's internal/stickerzip/pack_test.go
        const golden = `{
\t"format": "telegram-stickers-zip",
\t"version": 1,
\t"source": "telegram",
\t"name": "Tiny",
\t"title": "Tiny <3",
\t"sticker_type": "custom_emoji",
\t"icon": null,
\t"stickers": [
\t\t{
\t\t\t"file": "001.tgs",
\t\t\t"emoji": [
\t\t\t\t"🎉"
\t\t\t],
\t\t\t"kind": "animated",
\t\t\t"width": 100,
\t\t\t"height": 100
\t\t},
\t\t{
\t\t\t"file": "002.webp",
\t\t\t"emoji": [],
\t\t\t"kind": "still",
\t\t\t"width": 100,
\t\t\t"height": 100
\t\t}
\t]
}
`;

        const parsed = await parseStickerZip(
            telegramStickersZip(golden, { "001.tgs": fakeTgs("1"), "002.webp": fakeWebp("2") }),
        );

        expect(parsed).toMatchObject({
            title: "Tiny <3",
            name: "Tiny",
            stickerType: "custom_emoji",
            icon: undefined,
            stickers: [
                { emoji: ["🎉"], kind: "animated", width: 100, height: 100 },
                { emoji: [], kind: "still", width: 100, height: 100 },
            ],
            skipped: 0,
        });
        expect(await bytesOf(parsed.stickers[0].blob)).toEqual([...fakeTgs("1")]);
        expect(await bytesOf(parsed.stickers[1].blob)).toEqual([...fakeWebp("2")]);
    });

    it("ignores fields it doesn't know, as the format may gain them within its version", async () => {
        const zip = telegramStickersZip(
            telegramManifest({
                mask_positions: [],
                stickers: [manifestSticker("001.webp", { needs_repainting: true, premium: { file: "x" } })],
            }),
            { "001.webp": fakeWebp("1") },
        );

        await expect(parseStickerZip(zip)).resolves.toMatchObject({ stickers: [{ emoji: ["🐱"] }] });
    });

    it("reads stickers deflated by an archiver too", async () => {
        const manifest = JSON.stringify(telegramManifest({ stickers: [manifestSticker("001.webp")] }));
        const zip = zipOf(
            { name: "manifest.json", data: manifest, method: 8 },
            { name: "001.webp", data: fakeWebp("deflated"), method: 8 },
        );

        const parsed = await parseStickerZip(zip);

        expect(await bytesOf(parsed.stickers[0].blob)).toEqual([...fakeWebp("deflated")]);
    });

    describe("refuses", () => {
        it.each([
            ["an empty file", new Blob([])],
            [
                "a PNG",
                new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Uint8Array(40)])]),
            ],
            ["text", new Blob(["PK but not really a zip at all"])],
        ])("%s, which isn't a zip", async (_, file) => {
            await expect(parseStickerZip(file)).rejects.toEqual(problem(StickerZipError.NotZip));
        });

        it("a zip without manifest.json", async () => {
            await expect(parseStickerZip(zipOf({ name: "001.webp", data: fakeWebp("1") }))).rejects.toEqual(
                problem(StickerZipError.NoManifest),
            );
            await expect(parseStickerZip(zipOf())).rejects.toEqual(problem(StickerZipError.NoManifest));
        });

        it.each([
            ["isn't JSON", "{ format: telegram"],
            ["isn't UTF-8", new Uint8Array([0x7b, 0xff, 0xfe, 0x7d])],
            ["isn't an object", "[]"],
            ["has no name", { ...telegramManifest({ stickers: [manifestSticker("001.webp")] }), name: undefined }],
            [
                "has a name Telegram wouldn't give",
                telegramManifest({ name: "../cats", stickers: [manifestSticker("001.webp")] }),
            ],
            ["has no title", telegramManifest({ title: 3, stickers: [manifestSticker("001.webp")] })],
            ["has no list of stickers", telegramManifest({ stickers: { "001.webp": {} } })],
        ])("a manifest that %s", async (_, manifest) => {
            const json =
                manifest instanceof Uint8Array || typeof manifest === "string" ? manifest : JSON.stringify(manifest);
            const zip = zipOf({ name: "manifest.json", data: json }, { name: "001.webp", data: fakeWebp("1") });

            await expect(parseStickerZip(zip)).rejects.toEqual(problem(StickerZipError.BadManifest));
        });

        it.each([
            ["another format", { format: "sticker-zip-of-another-app" }],
            ["no format", { format: undefined }],
            ["another source", { source: "discord" }],
        ])("a zip of %s", async (_, fields) => {
            await expect(parseStickerZip(oneSticker(fields))).rejects.toEqual(problem(StickerZipError.UnknownFormat));
        });

        it("a version it doesn't know, saying which", async () => {
            await expect(parseStickerZip(oneSticker({ version: 2 }))).rejects.toEqual(
                problem(StickerZipError.UnsupportedVersion, { version: 2 }),
            );
            await expect(parseStickerZip(oneSticker({ version: "1" }))).rejects.toEqual(
                problem(StickerZipError.UnsupportedVersion, { version: undefined }),
            );
        });

        it.each([
            "../001.webp",
            "/001.webp",
            "..\\001.webp",
            "stickers/001.webp",
            "stickers/",
            "001.png",
            "1.webp",
            "0001.webp",
            "001.WEBP",
            "Manifest.json",
            "icon.gif",
            "001.webp ",
        ])("an entry named %j, which the bot never writes", async (name) => {
            const zip = telegramStickersZip(telegramManifest({ stickers: [manifestSticker(name)] }), {
                [name]: fakeWebp("odd"),
            });

            await expect(parseStickerZip(zip)).rejects.toEqual(problem(StickerZipError.BadEntry));
        });

        it("two entries of the same name", async () => {
            const manifest = JSON.stringify(telegramManifest({ stickers: [manifestSticker("001.webp")] }));
            const zip = zipOf(
                { name: "manifest.json", data: manifest },
                { name: "001.webp", data: fakeWebp("1") },
                { name: "001.webp", data: fakeWebp("evil") },
            );

            await expect(parseStickerZip(zip)).rejects.toEqual(problem(StickerZipError.BadEntry));
        });

        it("a compression the bot doesn't use, and a stored entry whose sizes disagree", async () => {
            const manifest = JSON.stringify(telegramManifest({ stickers: [manifestSticker("001.webp")] }));
            const lzma = zipOf({ name: "manifest.json", data: manifest }, { name: "001.webp", data: "x", method: 14 });
            const uneven = buildZip([
                { name: "manifest.json", data: manifest },
                { name: "001.webp", data: fakeWebp("1") },
            ]);
            // The central directory's size of the second entry, as stored, against its size once extracted
            const view = new DataView(uneven.buffer);
            const central = uneven.length - 22 - (46 + "001.webp".length);
            view.setUint32(central + 20, view.getUint32(central + 24, true) + 1, true);

            await expect(parseStickerZip(lzma)).rejects.toEqual(problem(StickerZipError.BadEntry));
            await expect(parseStickerZip(new Blob([uneven]))).rejects.toEqual(problem(StickerZipError.BadEntry));
        });

        it("a zip larger than it reads, without reading it", async () => {
            const huge = new Blob(["not read"]);
            Object.defineProperty(huge, "size", { value: MAX_STICKER_ZIP_BYTES + 1 });
            Object.defineProperty(huge, "arrayBuffer", { value: () => Promise.reject(new Error("read")) });

            await expect(parseStickerZip(huge)).rejects.toEqual(problem(StickerZipError.TooLarge));
        });

        it("an entry larger than any Telegram file, before extracting it", async () => {
            const entries = [
                {
                    name: "manifest.json",
                    data: JSON.stringify(telegramManifest({ stickers: [manifestSticker("001.webp")] })),
                },
                { name: "001.webp", data: fakeWebp("1"), claimedSize: MAX_STICKER_ZIP_ENTRY_BYTES + 1 },
            ];

            await expect(parseStickerZip(zipOf(...entries))).rejects.toEqual(problem(StickerZipError.TooLarge));
        });

        it("entries larger than a set's files together", async () => {
            const stickers = Array.from({ length: 65 }, (_, index) =>
                manifestSticker(`${String(index + 1).padStart(3, "0")}.webp`),
            );
            const zip = zipOf(
                { name: "manifest.json", data: JSON.stringify(telegramManifest({ stickers })) },
                ...stickers.map(({ file }) => ({
                    name: file as string,
                    data: fakeWebp("1"),
                    claimedSize: MAX_STICKER_ZIP_ENTRY_BYTES,
                })),
            );

            await expect(parseStickerZip(zip)).rejects.toEqual(problem(StickerZipError.TooLarge));
        });

        it("more entries or stickers than a set holds", async () => {
            const names = Array.from(
                { length: MAX_STICKER_ZIP_ENTRIES },
                (_, index) => `${String(index + 1).padStart(3, "0")}.webp`,
            );
            const stickers = names.map((name) => manifestSticker(name));
            const tooManyEntries = telegramStickersZip(
                telegramManifest({ stickers }),
                Object.fromEntries(names.map((name) => [name, fakeWebp(name)])),
            );
            const tooManyStickers = oneSticker({ stickers: [...stickers, manifestSticker("001.webp")] });

            await expect(parseStickerZip(tooManyEntries)).rejects.toEqual(problem(StickerZipError.TooLarge));
            await expect(parseStickerZip(tooManyStickers)).rejects.toEqual(problem(StickerZipError.TooLarge));
        });

        it("a set without a sticker that can be read", async () => {
            const unreadable = telegramStickersZip(
                telegramManifest({
                    stickers: [
                        manifestSticker("001.tgs", { kind: "animated" }),
                        manifestSticker("002.webm", { kind: "video" }),
                        manifestSticker("003.webp", { width: 0 }),
                    ],
                }),
                { "001.tgs": "lottie", "002.webm": "video", "003.webp": fakeWebp("3") },
            );

            await expect(parseStickerZip(unreadable)).rejects.toEqual(problem(StickerZipError.Empty));
            await expect(parseStickerZip(telegramStickersZip(telegramManifest({ stickers: [] })))).rejects.toEqual(
                problem(StickerZipError.Empty),
            );
        });
    });

    it.each([
        ["a sticker", { "002.webp": fakeWebp("2") }, {}],
        ["an icon", { "icon.webp": fakeWebp("icon") }, { icon: null }],
        ["another icon than the manifest's", { "icon.webp": fakeWebp("icon") }, { icon: "icon.tgs" }],
    ])("ignores %s the manifest doesn't name, as a later bot may add files", async (_, files, fields) => {
        const parsed = await parseStickerZip(oneSticker(fields, files));

        expect(parsed.stickers).toHaveLength(1);
        expect(await bytesOf(parsed.stickers[0].blob)).toEqual([...fakeWebp("1")]);
        expect(parsed.icon).toBeUndefined();
        expect(parsed.skipped).toBe(0);
    });

    it("counts stickers described wrongly, or whose file isn't what it claims, and reads the rest", async () => {
        const stickers = [
            manifestSticker("001.webp"),
            manifestSticker("002.webp", { kind: "animated" }),
            manifestSticker("003.webp", { kind: "sticker" }),
            manifestSticker("004.webp", { width: -1 }),
            manifestSticker("005.webp", { height: 1.5 }),
            manifestSticker("006.webp", { emoji: "🐱" }),
            manifestSticker("007.webp"),
            manifestSticker("008.webp"),
            manifestSticker("001.webp"),
            manifestSticker("009.webp"),
            "010.webp",
            manifestSticker("011.webp", { file: 7 }),
        ];
        const files = Object.fromEntries(
            ["001", "002", "003", "004", "005", "006", "008"].map((counter) => [`${counter}.webp`, fakeWebp(counter)]),
        );
        files["009.webp"] = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
        stickers.push(
            manifestSticker("012.tgs", { kind: "animated" }),
            manifestSticker("013.tgs", { kind: "animated" }),
            manifestSticker("014.webm", { kind: "video" }),
            manifestSticker("015.webm", { kind: "video" }),
        );
        files["012.tgs"] = fakeTgs("012");
        files["013.tgs"] = fakeWebp("013");
        files["014.webm"] = fakeWebm("014");
        files["015.webm"] = fakeTgs("015");

        const parsed = await parseStickerZip(telegramStickersZip(telegramManifest({ stickers }), files));

        expect(await Promise.all(parsed.stickers.map((sticker) => bytesOf(sticker.blob)))).toEqual([
            [...fakeWebp("001")],
            [...fakeWebp("008")],
            [...fakeTgs("012")],
            [...fakeWebm("014")],
        ]);
        expect(parsed.stickers.map((sticker) => sticker.blob.type)).toEqual([
            "image/webp",
            "image/webp",
            "application/x-tgsticker",
            "video/webm",
        ]);
        // 002 to 006 are described wrongly, 007 is missing, 001 comes twice, 009 is a PNG, two aren't stickers, and
        // 013 and 015 aren't the kind they claim
        expect(parsed.skipped).toBe(12);
    });

    it("keeps emoji alone, without repeats, 20 at most", async () => {
        const many = [..."😀😃😄😁😆😅😂🤣😊😇🙂🙃😉😌😍🥰😘😗😙😚😋"];
        const zip = oneSticker({
            stickers: [manifestSticker("001.webp", { emoji: ["😺", "cat", "😺", 3, null, ...many] })],
        });

        const [sticker] = (await parseStickerZip(zip)).stickers;

        expect(sticker.emoji).toEqual(["😺", ...many.slice(0, 19)]);
    });

    it("cleans up the title, and names a set without one by its short name", async () => {
        const title = async (value: string): Promise<string> =>
            (await parseStickerZip(oneSticker({ title: value }))).title;

        expect(await title("  Cats\n\tand\u0000 ‮dogs⁦ ")).toBe("Cats and dogs");
        expect(await title("🐱".repeat(70))).toBe("🐱".repeat(64));
        expect(await title(" \u0007 ")).toBe("Cats");
    });

    it.each([
        ["regular", "regular"],
        ["mask", "mask"],
        ["custom_emoji", "custom_emoji"],
        ["hologram", "regular"],
        [undefined, "regular"],
    ])("reads the set's type %s as %s", async (value, type) => {
        await expect(parseStickerZip(oneSticker({ sticker_type: value }))).resolves.toMatchObject({
            stickerType: type,
        });
    });

    it("reads the icon of each kind, and leaves out one that is missing or not what it claims", async () => {
        const icon = async (
            fields: Record<string, unknown>,
            files: Record<string, Uint8Array | string>,
        ): Promise<Blob | undefined> => (await parseStickerZip(oneSticker(fields, files))).icon;

        expect(await icon({ icon: "icon.tgs" }, { "icon.tgs": "lottie" })).toBeUndefined();
        expect(await icon({ icon: "icon.webm" }, { "icon.webm": "video" })).toBeUndefined();
        expect(await icon({ icon: "icon.webp" }, {})).toBeUndefined();
        expect(await icon({ icon: "icon.webp" }, { "icon.webp": "GIF89a" })).toBeUndefined();
        expect(await icon({ icon: "001.webp" }, {})).toBeUndefined();
        expect(await bytesOf((await icon({ icon: "icon.webp" }, { "icon.webp": fakeWebp("icon") }))!)).toEqual([
            ...fakeWebp("icon"),
        ]);
        await expect(icon({ icon: "icon.tgs" }, { "icon.tgs": fakeTgs("icon") })).resolves.toMatchObject({
            type: "application/x-tgsticker",
        });
        await expect(icon({ icon: "icon.webm" }, { "icon.webm": fakeWebm("icon") })).resolves.toMatchObject({
            type: "video/webm",
        });
    });
});
