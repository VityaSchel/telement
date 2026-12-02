/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { ebmlDocType, isWebm } from "./loadStickerVideo";

/** An EBML header of these children, each an ID and its bytes. */
function header(...children: Array<[number[], number[]]>): Uint8Array<ArrayBuffer> {
    const body = children.flatMap(([id, data]) => [...id, 0x80 | data.length, ...data]);
    return new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x80 | body.length, ...body]);
}

const text = (value: string): number[] => [...new TextEncoder().encode(value)];

describe("ebmlDocType", () => {
    it("reads the document type of an EBML header, among its other elements", () => {
        const webm = header(
            [[0x42, 0x86], [1]],
            [[0x42, 0xf7], [1]],
            [[0x42, 0x82], text("webm")],
            [[0x42, 0x87], [4]],
        );

        expect(ebmlDocType(webm)).toBe("webm");
        expect(ebmlDocType(header([[0x42, 0x82], text("matroska")]))).toBe("matroska");
        // Some writers pad it with zeros
        expect(
            ebmlDocType(
                header([
                    [0x42, 0x82],
                    [...text("webm"), 0, 0],
                ]),
            ),
        ).toBe("webm");
    });

    it("reads none from a file that isn't EBML, or a header that is cut short or lacks one", () => {
        expect(ebmlDocType(new Uint8Array([0x52, 0x49, 0x46, 0x46]))).toBeUndefined();
        expect(ebmlDocType(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]))).toBeUndefined();
        expect(ebmlDocType(header([[0x42, 0x86], [1]]))).toBeUndefined();
        expect(ebmlDocType(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x88, 0x42, 0x82, 0x00]))).toBeUndefined();
        expect(ebmlDocType(new Uint8Array([]))).toBeUndefined();
    });
});

describe("isWebm", () => {
    it("tells a WebM file by its header", async () => {
        await expect(isWebm(new Blob([header([[0x42, 0x82], text("webm")])]))).resolves.toBe(true);
        await expect(isWebm(new Blob([header([[0x42, 0x82], text("matroska")])]))).resolves.toBe(false);
    });
});
