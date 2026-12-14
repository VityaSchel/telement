/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { omit } from "lodash";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";

import { mediaFromMxc } from "../../customisations/Media";
import { isRecord, stringList } from "../json";
import { type ImagePackContent, PACK_SNAPSHOT_FIELD } from "./imagePackEvents";
import { parseImagePackContent } from "./parseImagePack";

/** What a snapshot says it is, so that other JSON in the media repository isn't taken for one. */
export const PACK_SNAPSHOT_TYPE = "dev.hloth.telement.image_pack_snapshot";

/** The snapshot format Telement writes and reads. */
const PACK_SNAPSHOT_VERSION = 1;

/** Twice the largest pack Telement writes, so that a snapshot of a pack another client made larger still loads. */
const MAX_SNAPSHOT_BYTES = 128 * 1024;

/**
 * A shared pack as it was when it was shared or last changed: where it is, the servers to join its room through, and
 * its content. Telement shows and copies a shared pack from its snapshot, as joining its room would show the room's
 * members who added the pack, and room state can't be read without joining.
 */
export interface PackSnapshot {
    roomId: string;
    stateKey: string;
    via: string[];
    content: ImagePackContent;
}

/** Thrown when a snapshot can't be read: too large, not JSON, or not a snapshot of the pack it should be. */
export class PackSnapshotError extends Error {
    public constructor(message: string) {
        super(message);
        this.name = "PackSnapshotError";
    }
}

/**
 * The snapshot's JSON. The content leaves out the reference to the snapshot itself, which a later snapshot replaces.
 */
export function serializePackSnapshot(snapshot: PackSnapshot): string {
    const content: ImagePackContent = { ...snapshot.content, pack: omit(snapshot.content.pack, PACK_SNAPSHOT_FIELD) };
    return JSON.stringify({
        type: PACK_SNAPSHOT_TYPE,
        version: PACK_SNAPSHOT_VERSION,
        room_id: snapshot.roomId,
        state_key: snapshot.stateKey,
        via: snapshot.via,
        content,
    });
}

/**
 * Reads a snapshot's JSON, or null if it isn't a snapshot of this version with a readable pack.
 */
export function parsePackSnapshot(json: unknown): PackSnapshot | null {
    if (!isRecord(json)) return null;
    const { type, version, room_id: roomId, state_key: stateKey, via, content } = json;
    if (type !== PACK_SNAPSHOT_TYPE || version !== PACK_SNAPSHOT_VERSION) return null;
    if (typeof roomId !== "string" || typeof stateKey !== "string") return null;
    const parsed = parseImagePackContent(content);
    if (!parsed) return null;
    return {
        roomId,
        stateKey,
        via: stringList(via),
        content: parsed.content,
    };
}

/**
 * Uploads a snapshot to the media repository, unencrypted as the pack's room is public.
 *
 * @returns its `mxc://` URL.
 */
export async function uploadPackSnapshot(client: MatrixClient, snapshot: PackSnapshot): Promise<string> {
    const blob = new Blob([serializePackSnapshot(snapshot)], { type: "application/json" });
    const { content_uri: url } = await client.uploadContent(blob, { type: blob.type, includeFilename: false });
    return url;
}

/** Snapshots never change once uploaded, so each is fetched once per client. */
const loadedByClient = new WeakMap<MatrixClient, Map<string, Promise<PackSnapshot>>>();

/**
 * A snapshot's text, read up to {@link MAX_SNAPSHOT_BYTES}: a body without a Content-Length that goes past it stops
 * downloading there rather than being read whole.
 */
async function readSnapshotText(response: Response): Promise<string> {
    const length = Number(response.headers.get("Content-Length"));
    if (length > MAX_SNAPSHOT_BYTES) throw new PackSnapshotError(`The snapshot is ${length} bytes`);
    if (!response.body) return "";
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    let size = 0;
    let chunk = await reader.read();
    while (!chunk.done) {
        size += chunk.value.byteLength;
        if (size > MAX_SNAPSHOT_BYTES) {
            await reader.cancel();
            throw new PackSnapshotError(`The snapshot is over ${MAX_SNAPSHOT_BYTES} bytes`);
        }
        text += decoder.decode(chunk.value, { stream: true });
        chunk = await reader.read();
    }
    return text + decoder.decode();
}

async function fetchPackSnapshot(client: MatrixClient, url: string): Promise<PackSnapshot> {
    const response = await mediaFromMxc(url, client).downloadSource();
    const text = await readSnapshotText(response);
    let json: unknown;
    try {
        json = JSON.parse(text);
    } catch {
        throw new PackSnapshotError("The snapshot isn't JSON");
    }
    const snapshot = parsePackSnapshot(json);
    if (!snapshot) throw new PackSnapshotError("The snapshot isn't one Telement reads");
    return snapshot;
}

/**
 * Downloads a pack's snapshot, through the user's server, which fetches it from the sharer's.
 *
 * @param pack - The pack the snapshot should be of, as the sticker or link naming it says.
 * @throws PackSnapshotError if the snapshot is too large, unreadable, or of another pack
 */
export async function loadPackSnapshot(
    client: MatrixClient,
    url: string,
    pack: { roomId: string; stateKey?: string },
): Promise<PackSnapshot> {
    let loaded = loadedByClient.get(client);
    if (!loaded) loadedByClient.set(client, (loaded = new Map()));
    let pending = loaded.get(url);
    if (!pending) {
        pending = fetchPackSnapshot(client, url);
        loaded.set(url, pending);
        pending.catch(() => loaded.delete(url));
    }
    const snapshot = await pending;
    if (snapshot.roomId !== pack.roomId || (pack.stateKey !== undefined && snapshot.stateKey !== pack.stateKey)) {
        throw new PackSnapshotError("The snapshot is of another pack");
    }
    return snapshot;
}
