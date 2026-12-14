/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";

import { mediaFromMxc } from "../../customisations/Media";
import {
    loadPackSnapshot,
    PACK_SNAPSHOT_TYPE,
    PackSnapshotError,
    parsePackSnapshot,
    serializePackSnapshot,
    uploadPackSnapshot,
} from "./packSnapshot";

vi.mock("../../customisations/Media", () => ({ mediaFromMxc: vi.fn() }));

const ROOM = "!moods:example.org";
const URL = "mxc://example.org/snapshot";
const content = {
    images: { grin: { url: "mxc://example.org/grin" } },
    pack: { display_name: "Daily moods" },
};
const snapshot = { roomId: ROOM, stateKey: "moods", via: ["example.org"], content };
const json = {
    type: PACK_SNAPSHOT_TYPE,
    version: 1,
    room_id: ROOM,
    state_key: "moods",
    via: ["example.org"],
    content,
};

describe("pack snapshots", () => {
    let client: MatrixClient;
    const downloadSource = vi.fn<() => Promise<Response>>();

    beforeEach(() => {
        client = { uploadContent: vi.fn() } as unknown as MatrixClient;
        vi.mocked(mediaFromMxc).mockReturnValue({ downloadSource } as unknown as ReturnType<typeof mediaFromMxc>);
        downloadSource.mockImplementation(async () => new Response(JSON.stringify(json)));
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    it("writes a pack's place and content, without the snapshot it names", () => {
        const named = { ...content, pack: { ...content.pack, "dev.hloth.telement.snapshot": { url: URL, via: [] } } };

        expect(JSON.parse(serializePackSnapshot({ ...snapshot, content: named }))).toEqual(json);
    });

    it("reads what it writes", () => {
        expect(parsePackSnapshot(JSON.parse(serializePackSnapshot(snapshot)))).toEqual(snapshot);
    });

    it.each([
        ["not an object", "snapshot"],
        ["another type", { ...json, type: "org.example.other" }],
        ["another version", { ...json, version: 2 }],
        ["no room", { ...json, room_id: undefined }],
        ["no state key", { ...json, state_key: 7 }],
        ["no pack", { ...json, content: { pack: {} } }],
    ])("refuses %s", (_, value) => {
        expect(parsePackSnapshot(value)).toBeNull();
    });

    it("keeps only the servers among what it names to join through", () => {
        expect(parsePackSnapshot({ ...json, via: ["example.org", 7] })?.via).toEqual(["example.org"]);
        expect(parsePackSnapshot({ ...json, via: "example.org" })?.via).toEqual([]);
    });

    it("uploads a snapshot as JSON", async () => {
        vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: URL });

        expect(await uploadPackSnapshot(client, snapshot)).toBe(URL);

        const [blob, options] = vi.mocked(client.uploadContent).mock.calls[0];
        expect(options).toEqual({ type: "application/json", includeFilename: false });
        expect(JSON.parse(await (blob as Blob).text())).toEqual(json);
    });

    it("loads a snapshot once, as it never changes", async () => {
        expect(await loadPackSnapshot(client, URL, { roomId: ROOM, stateKey: "moods" })).toEqual(snapshot);
        expect(await loadPackSnapshot(client, URL, { roomId: ROOM })).toEqual(snapshot);

        expect(mediaFromMxc).toHaveBeenCalledWith(URL, client);
        expect(downloadSource).toHaveBeenCalledTimes(1);
    });

    it("loads a snapshot again after it failed to load", async () => {
        downloadSource.mockRejectedValueOnce(new Error("offline"));

        await expect(loadPackSnapshot(client, URL, { roomId: ROOM })).rejects.toThrow("offline");
        expect(await loadPackSnapshot(client, URL, { roomId: ROOM })).toEqual(snapshot);
    });

    it.each([
        ["of another room", { roomId: "!other:example.org" }],
        ["of another pack", { roomId: ROOM, stateKey: "other" }],
    ])("refuses a snapshot %s than the sticker or link names", async (_, pack) => {
        await expect(loadPackSnapshot(client, URL, pack)).rejects.toThrow(PackSnapshotError);
    });

    it.each([
        ["says it is too large", () => new Response("{}", { headers: { "Content-Length": "200000" } })],
        ["is too large", () => new Response(" ".repeat(140_000))],
        [
            "is too large in bytes, if not in characters",
            () => new Response(JSON.stringify({ ...json, pad: "é".repeat(70_000) })),
        ],
        ["isn't JSON", () => new Response("not json")],
        ["isn't a snapshot", () => new Response(JSON.stringify({ type: "org.example.other" }))],
    ])("refuses a snapshot that %s", async (_, response) => {
        downloadSource.mockImplementation(async () => response());

        await expect(loadPackSnapshot(client, URL, { roomId: ROOM })).rejects.toThrow(PackSnapshotError);
    });

    it("stops downloading a snapshot that doesn't say its size once it is too large", async () => {
        const cancel = vi.fn();
        const endless = new ReadableStream<Uint8Array>({
            pull: (controller) => controller.enqueue(new Uint8Array(64 * 1024).fill(0x20)),
            cancel,
        });
        downloadSource.mockImplementation(async () => new Response(endless));

        await expect(loadPackSnapshot(client, URL, { roomId: ROOM })).rejects.toThrow(PackSnapshotError);
        expect(cancel).toHaveBeenCalled();
    });
});
