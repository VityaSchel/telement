/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** An EBML element read back from a file, with its children when it is a master element. */
export interface EbmlElement {
    id: number;
    data: Uint8Array;
    children?: EbmlElement[];
}

/**
 * The IDs of the elements a WebM file of Telement's holds, copied from the Matroska spec rather than taken from
 * `webmWriter.ts`, so that tests check the writer's own.
 */
export const ID = {
    EBML: 0x1a45dfa3,
    DocType: 0x4282,
    DocTypeVersion: 0x4287,
    Segment: 0x18538067,
    Info: 0x1549a966,
    TimestampScale: 0x2ad7b1,
    Duration: 0x4489,
    Tracks: 0x1654ae6b,
    TrackEntry: 0xae,
    CodecID: 0x86,
    DefaultDuration: 0x23e383,
    MaxBlockAdditionID: 0x55ee,
    Video: 0xe0,
    PixelWidth: 0xb0,
    PixelHeight: 0xba,
    AlphaMode: 0x53c0,
    Cluster: 0x1f43b675,
    Timestamp: 0xe7,
    SimpleBlock: 0xa3,
    BlockGroup: 0xa0,
    Block: 0xa1,
    ReferenceBlock: 0xfb,
    BlockAdditions: 0x75a1,
    BlockMore: 0xa6,
    BlockAddID: 0xee,
    BlockAdditional: 0xa5,
};

/** The master elements a WebM file of Telement's holds, whose bodies are more elements. */
const MASTER_IDS = new Set([
    ID.EBML,
    ID.Segment,
    ID.Info,
    ID.Tracks,
    ID.TrackEntry,
    ID.Video,
    ID.Cluster,
    ID.BlockGroup,
    ID.BlockAdditions,
    ID.BlockMore,
]);

function vint(bytes: Uint8Array, offset: number, keepMarker: boolean): { value: number; length: number } {
    const first = bytes[offset];
    const length = Math.clz32(first) - 23;
    if (length < 1 || length > 8) throw new Error(`Bad EBML number at ${offset}`);
    let value = keepMarker ? first : first & (0xff >> length);
    for (let index = 1; index < length; index++) value = value * 256 + bytes[offset + index];
    return { value, length };
}

/** Reads every element of an EBML file, strictly: each must fit inside the one around it. */
export function readEbml(bytes: Uint8Array, start = 0, end = bytes.length): EbmlElement[] {
    const elements: EbmlElement[] = [];
    let offset = start;
    while (offset < end) {
        const id = vint(bytes, offset, true);
        const size = vint(bytes, offset + id.length, false);
        const body = offset + id.length + size.length;
        if (body + size.value > end) throw new Error(`Element ${id.value.toString(16)} overruns its parent`);
        const data = bytes.subarray(body, body + size.value);
        elements.push({
            id: id.value,
            data,
            children: MASTER_IDS.has(id.value) ? readEbml(bytes, body, body + size.value) : undefined,
        });
        offset = body + size.value;
    }
    return elements;
}

/** The first element with this ID, searched depth first. */
export function findElement(elements: EbmlElement[], id: number): EbmlElement | undefined {
    for (const element of elements) {
        if (element.id === id) return element;
        const found = element.children && findElement(element.children, id);
        if (found) return found;
    }
    return undefined;
}

/** Every element with this ID, depth first. */
export function findElements(elements: EbmlElement[], id: number): EbmlElement[] {
    return elements.flatMap((element) => [
        ...(element.id === id ? [element] : []),
        ...(element.children ? findElements(element.children, id) : []),
    ]);
}

export function readUint(element: EbmlElement): number {
    return element.data.reduce((value, byte) => value * 256 + byte, 0);
}

export function readFloat(element: EbmlElement): number {
    const view = new DataView(element.data.buffer, element.data.byteOffset, element.data.byteLength);
    return element.data.byteLength === 4 ? view.getFloat32(0) : view.getFloat64(0);
}

export function readText(element: EbmlElement): string {
    return new TextDecoder().decode(element.data);
}
