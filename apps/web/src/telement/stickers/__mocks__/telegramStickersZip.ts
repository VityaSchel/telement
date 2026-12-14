/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { deflateSync } from "fflate";

/**
 * An entry of a zip built for a test, stored as given unless it says otherwise.
 */
export interface TestZipEntry {
    name: string;
    data: Uint8Array | string;
    /** The compression method the headers name: 0 (stored) by default, 8 deflates the data. */
    method?: number;
    /** A size for the headers to claim instead of the real one, to test the caps without large zips. */
    claimedSize?: number;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
    let crc = index;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    return crc >>> 0;
});

function crc32(data: Uint8Array): number {
    let crc = 0xffffffff;
    for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}

const bytes = (data: Uint8Array | string): Uint8Array =>
    typeof data === "string" ? new TextEncoder().encode(data) : data;

/**
 * A zip laid out as the telegram-stickers-zip bot writes one: entries in order, their sizes and CRC-32 in the local
 * headers, no data descriptors, no folders. Names and sizes are written as given, odd or repeated ones too.
 */
export function buildZip(entries: TestZipEntry[]): Uint8Array<ArrayBuffer> {
    const parts: Uint8Array[] = [];
    const central: Uint8Array[] = [];
    let offset = 0;
    for (const entry of entries) {
        const name = new TextEncoder().encode(entry.name);
        const data = bytes(entry.data);
        const method = entry.method ?? 0;
        const stored = method === 8 ? deflateSync(data) : data;
        const size = entry.claimedSize ?? stored.length;
        const originalSize = entry.claimedSize ?? data.length;
        const crc = crc32(data);

        const local = new DataView(new ArrayBuffer(30));
        local.setUint32(0, 0x04034b50, true);
        local.setUint16(4, 20, true);
        local.setUint16(8, method, true);
        local.setUint32(14, crc, true);
        local.setUint32(18, size, true);
        local.setUint32(22, originalSize, true);
        local.setUint16(26, name.length, true);
        parts.push(new Uint8Array(local.buffer), name, stored);

        const header = new DataView(new ArrayBuffer(46));
        header.setUint32(0, 0x02014b50, true);
        header.setUint16(4, 20, true);
        header.setUint16(6, 20, true);
        header.setUint16(10, method, true);
        header.setUint32(16, crc, true);
        header.setUint32(20, size, true);
        header.setUint32(24, originalSize, true);
        header.setUint16(28, name.length, true);
        header.setUint32(42, offset, true);
        central.push(new Uint8Array(header.buffer), name);

        offset += 30 + name.length + stored.length;
    }

    const centralSize = central.reduce((sum, part) => sum + part.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, offset, true);

    const all = [...parts, ...central, new Uint8Array(end.buffer)];
    const zip = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
    let position = 0;
    for (const part of all) {
        zip.set(part, position);
        position += part.length;
    }
    return zip;
}

/**
 * The first bytes of a WebP file, then a tag, so that each sticker is told apart. Enough for Telement to take it for
 * WebP; only a browser test needs images that decode.
 */
export function fakeWebp(tag: string): Uint8Array {
    return bytes(`RIFF\x20\x00\x00\x00WEBPVP8L${tag}`);
}

/** The first bytes of a TGS file (gzip's), then a tag. Enough for Telement to take it for TGS until it ungzips it. */
export function fakeTgs(tag: string): Uint8Array<ArrayBuffer> {
    return new Uint8Array([0x1f, 0x8b, 0x08, 0x00, ...bytes(tag)]);
}

/** The first bytes of a WebM file (EBML's), then a tag. Enough for Telement to take it for WebM until it plays it. */
export function fakeWebm(tag: string): Uint8Array<ArrayBuffer> {
    return new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...bytes(tag)]);
}

/** An EBML header of these children, each an ID and its bytes. */
export function header(...children: Array<[number[], number[]]>): Uint8Array<ArrayBuffer> {
    const body = children.flatMap(([id, data]) => [...id, 0x80 | data.length, ...data]);
    return new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x80 | body.length, ...body]);
}

/** A string's UTF-8 bytes, for an element's data. */
export function text(value: string): number[] {
    return [...new TextEncoder().encode(value)];
}

/**
 * A manifest as the bot writes it, for a regular set named Cats with the stickers given.
 */
export function telegramManifest(fields: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        format: "telegram-stickers-zip",
        version: 1,
        source: "telegram",
        name: "Cats",
        title: "Cats",
        sticker_type: "regular",
        icon: null,
        stickers: [],
        ...fields,
    };
}

/**
 * A manifest's sticker entry: a still 512px sticker unless the fields say otherwise.
 */
export function manifestSticker(file: string, fields: Record<string, unknown> = {}): Record<string, unknown> {
    return { file, emoji: ["🐱"], kind: "still", width: 512, height: 512, ...fields };
}

/**
 * A zip of manifest.json, written first as the bot does, and the files given.
 */
export function telegramStickersZip(
    manifest: Record<string, unknown> | string,
    files: Record<string, Uint8Array | string> = {},
): Blob {
    const json = typeof manifest === "string" ? manifest : JSON.stringify(manifest, null, "\t");
    const entries = [
        { name: "manifest.json", data: json },
        ...Object.entries(files).map(([name, data]) => ({ name, data })),
    ];
    return new Blob([buildZip(entries)], { type: "application/zip" });
}
