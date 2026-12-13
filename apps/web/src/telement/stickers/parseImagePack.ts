/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { MatrixEvent } from "matrix-js-sdk/src/matrix";
import type { ImageInfo } from "matrix-js-sdk/src/types";

import {
    IMAGE_ORDER_FIELD,
    type ImagePackContent,
    type ImagePackImage,
    type ImagePackMeta,
    type ImagePackUsage,
    PACK_SNAPSHOT_FIELD,
    PACK_SOURCE_FIELD,
} from "./imagePackEvents";
import { readStickerEmoji } from "./stickerEmoji";

/**
 * An image of a pack, read from its content.
 */
export interface PackImage {
    /** Its key in the pack. Malformed shortcodes are kept, as the spec asks clients to still show them. */
    shortcode: string;
    /** Its `mxc://` URL. */
    url: string;
    body?: string;
    info: ImageInfo;
    /** The image's own usage, which only the unstable copy has. */
    usage?: ImagePackUsage[];
    /** Its emoji, see {@link readStickerEmoji}. */
    emoji: string[];
    /** Its position in the pack (MSC4389), 0 when missing. */
    order: number;
    /** The image as stored, with any keys Telement doesn't know. */
    content: ImagePackImage;
}

/**
 * A pack read from its content, before the room's name and avatar fill in what it lacks.
 */
export interface ParsedImagePack {
    displayName?: string;
    avatarUrl?: string;
    /** Empty means every usage. */
    usage: ImagePackUsage[];
    attribution?: string;
    /** For a copy of a pack from elsewhere, the pack it was copied from, with a shared pack's servers and snapshot. */
    copiedFrom?: { roomId: string; stateKey: string; via?: string[]; snapshot?: string };
    /** For a shared pack, its latest snapshot and the servers to join its room through. */
    snapshot?: { url: string; via: string[] };
    /** Every image whatever its usage, by order and then shortcode. */
    images: PackImage[];
    /** The content as stored, with any keys Telement doesn't know. */
    content: ImagePackContent;
}

const SHORTCODE = /^[A-Za-z0-9_-]{1,100}$/;

/**
 * Whether a shortcode follows the spec's grammar, which clients should enforce when they create or edit packs.
 */
export function isValidShortcode(shortcode: string): boolean {
    return SHORTCODE.test(shortcode);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringOrUndefined(value: unknown): string | undefined {
    return typeof value === "string" && value !== "" ? value : undefined;
}

function mxcOrUndefined(value: unknown): string | undefined {
    return typeof value === "string" && value.startsWith("mxc://") ? value : undefined;
}

function usageList(value: unknown): ImagePackUsage[] {
    return Array.isArray(value) ? value.filter((usage): usage is string => typeof usage === "string") : [];
}

function parseImage(shortcode: string, value: unknown): PackImage | null {
    if (!isRecord(value)) return null;
    // Only mxc URLs: the spec forbids fetching images from other schemes
    const url = mxcOrUndefined(value.url);
    if (!url) return null;

    const content = value as ImagePackImage;
    const order = value[IMAGE_ORDER_FIELD];
    const usage = Array.isArray(value.usage) ? usageList(value.usage) : undefined;
    return {
        shortcode,
        url,
        body: stringOrUndefined(value.body),
        info: isRecord(value.info) ? value.info : {},
        usage,
        emoji: readStickerEmoji(value),
        order: typeof order === "number" && Number.isFinite(order) ? order : 0,
        content,
    };
}

function serverList(value: unknown): string[] {
    return Array.isArray(value) ? value.filter((server): server is string => typeof server === "string") : [];
}

function isMxc(value: unknown): value is string {
    return typeof value === "string" && value.startsWith("mxc://");
}

function readCopiedFrom(meta: ImagePackMeta): ParsedImagePack["copiedFrom"] {
    const source = meta[PACK_SOURCE_FIELD];
    if (!isRecord(source) || typeof source.room_id !== "string" || typeof source.state_key !== "string") {
        return undefined;
    }
    const snapshot = source[PACK_SNAPSHOT_FIELD];
    return {
        roomId: source.room_id,
        stateKey: source.state_key,
        ...(source.via !== undefined && { via: serverList(source.via) }),
        ...(isMxc(snapshot) && { snapshot }),
    };
}

function readSnapshot(meta: ImagePackMeta): ParsedImagePack["snapshot"] {
    const snapshot = meta[PACK_SNAPSHOT_FIELD];
    if (!isRecord(snapshot) || !isMxc(snapshot.url)) return undefined;
    return { url: snapshot.url, via: serverList(snapshot.via) };
}

function compareImages(a: PackImage, b: PackImage): number {
    if (a.order !== b.order) return a.order - b.order;
    if (a.shortcode === b.shortcode) return 0;
    return a.shortcode < b.shortcode ? -1 : 1;
}

/**
 * Reads the content of a pack state event, or of the legacy personal pack. Returns null for a deleted pack: content
 * without an `images` object, as Telement and other clients delete a pack by sending `{}`.
 */
export function parseImagePackContent(content: unknown): ParsedImagePack | null {
    if (!isRecord(content) || !isRecord(content.images)) return null;

    const meta: ImagePackMeta = isRecord(content.pack) ? content.pack : {};
    const images = Object.entries(content.images)
        .map(([shortcode, image]) => parseImage(shortcode, image))
        .filter((image): image is PackImage => image !== null)
        .sort(compareImages);

    return {
        displayName: stringOrUndefined(meta.display_name),
        avatarUrl: mxcOrUndefined(meta.avatar_url),
        usage: usageList(meta.usage),
        attribution: stringOrUndefined(meta.attribution),
        copiedFrom: readCopiedFrom(meta),
        snapshot: readSnapshot(meta),
        images,
        content,
    };
}

const parsedEvents = new WeakMap<MatrixEvent, ParsedImagePack | null>();

/**
 * {@link parseImagePackContent} of a pack state event, read once per event. A redacted event is a deleted pack.
 */
export function parseImagePackEvent(event: MatrixEvent): ParsedImagePack | null {
    if (event.isRedacted()) return null;
    let parsed = parsedEvents.get(event);
    if (parsed === undefined) {
        parsed = parseImagePackContent(event.getContent());
        parsedEvents.set(event, parsed);
    }
    return parsed;
}

/**
 * Whether an image is offered as a sticker: by its own usage when it has one (unstable copies only), else by the
 * pack's. No usage means every usage.
 */
export function isStickerImage(image: PackImage, pack: ParsedImagePack): boolean {
    const usage = image.usage?.length ? image.usage : pack.usage;
    return usage.length === 0 || usage.includes("sticker");
}

/**
 * Of a pack's stable and unstable copies, the one to read: the newer, as a client that knows only one name edits only
 * that copy. The stable copy wins a tie. Telement's next write of the pack makes both copies the same again.
 */
export function pickPackCopy(stable?: MatrixEvent | null, unstable?: MatrixEvent | null): MatrixEvent | undefined {
    if (!stable) return unstable ?? undefined;
    if (!unstable) return stable;
    return unstable.getTs() > stable.getTs() ? unstable : stable;
}
