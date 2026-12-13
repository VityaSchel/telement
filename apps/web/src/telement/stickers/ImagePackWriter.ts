/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { isEqual, omit } from "lodash";
import {
    ClientEvent,
    EventType,
    GuestAccess,
    HistoryVisibility,
    JoinRule,
    KnownMembership,
    type MatrixClient,
    Preset,
    type Room,
    Visibility,
} from "matrix-js-sdk/src/matrix";
import { secureRandomString } from "matrix-js-sdk/src/randomstring";
import { logger } from "matrix-js-sdk/src/logger";
import type { ImageInfo } from "matrix-js-sdk/src/types";
import { getEmojiFromUnicode } from "@matrix-org/emojibase-bindings";

import { DefaultTagID } from "../../stores/room-list-v3/skip-list/tag";
import {
    IMAGE_ORDER_FIELD,
    type ImagePackContent,
    ImagePackEventType,
    type ImagePackImage,
    type ImagePackMeta,
    ImagePackRoomsEventType,
    PACK_ORDER_FIELD,
    PACK_SNAPSHOT_FIELD,
    PACK_SOURCE_FIELD,
    type PackSourceReference,
    SHARED_PACK_ROOM_FIELD,
} from "./imagePackEvents";
import { type EnabledRooms, readEnabledRooms } from "./enabledPacks";
import { findOwnPackRooms, ImagePackRoomType, isReferenceablePackRoom, isSharedPackRoom } from "./imagePackRoom";
import { isValidShortcode, parseImagePackContent, parseImagePackEvent, pickPackCopy } from "./parseImagePack";
import { normalizeEmoji, withStickerEmoji } from "./stickerEmoji";
import { type ImagePack, ImagePackSource } from "./ImagePackStore";
import { packRoomVia } from "./packRoomVia";
import { uploadPackSnapshot } from "./packSnapshot";
import { moveStickerSources } from "./stickerCollections";

/**
 * The pack room's name and topic. They stay English whatever the app's language: the room is created once and other
 * clients show it to the user on every device, where a translation would be stuck in the language of the day.
 */
const PACK_ROOM_NAME = "Telement stickers";
const PACK_ROOM_TOPIC = "Your sticker packs from Telement. Leaving this room deletes them.";

/**
 * The topic of a room made to share one pack, in English for the same reason.
 */
const SHARED_PACK_ROOM_TOPIC = "A sticker pack shared from Telement.";

/**
 * The most a pack's content may take, as JSON. A whole event may not exceed 64 KiB, and its envelope (IDs, hashes,
 * signatures) takes some of that.
 */
export const MAX_PACK_CONTENT_BYTES = 60_000;

/**
 * Telegram's limit of stickers in a pack, which Telement's editor keeps to. Packs from elsewhere may hold more.
 */
export const MAX_STICKERS_PER_PACK = 120;

/**
 * A pack's content is larger than {@link MAX_PACK_CONTENT_BYTES}.
 */
export class PackTooLargeError extends Error {
    public constructor(public readonly size: number) {
        super(`The pack's content takes ${size} bytes, more than ${MAX_PACK_CONTENT_BYTES}`);
        this.name = "PackTooLargeError";
    }
}

/**
 * The user may change the pack under neither name.
 */
export class PackPermissionError extends Error {
    public constructor(roomId: string) {
        super(`Not allowed to change sticker packs in ${roomId}`);
        this.name = "PackPermissionError";
    }
}

/**
 * Which copies of a pack a write reached. A copy the user may not change, or whose write failed twice, keeps its old
 * content, so the clients that read only that name don't see the change.
 */
export interface PackWriteResult {
    stable: boolean;
    unstable: boolean;
}

/**
 * A sticker to add to a pack: an uploaded image (see `uploadStickerImage`) and its emoji.
 */
export interface NewSticker {
    url: string;
    info: ImageInfo;
    emoji: string[];
}

/**
 * What a new pack starts with.
 */
export interface NewPack {
    name: string;
    avatarUrl?: string;
    stickers?: NewSticker[];
    /**
     * More of the pack's `pack` part, such as where it was imported from; its name, icon and usage come from the rest.
     */
    meta?: ImagePackMeta;
}

/**
 * Where a pack is: its room and its state key.
 */
export interface PackLocation {
    roomId: string;
    stateKey: string;
}

/**
 * How a pack is written.
 */
export interface PackWriteOptions {
    /**
     * For a pack in a room made to share it, whether it is shared, so that its snapshot is uploaded and named, or
     * no longer named; by default whether its room is public or knockable.
     */
    shared?: boolean;
}

/**
 * A pack just created: where it is and its content, which syncs only later.
 */
export interface CreatedPack extends PackLocation {
    content: ImagePackContent;
}

/**
 * The size of a pack's content as sent, in bytes.
 */
export function packContentSize(content: ImagePackContent): number {
    return new TextEncoder().encode(JSON.stringify(content)).length;
}

function assertPackFits(content: ImagePackContent): void {
    const size = packContentSize(content);
    if (size > MAX_PACK_CONTENT_BYTES) throw new PackTooLargeError(size);
}

/**
 * Which copies of a room's packs the user may change. Both default to the room's `state_default` (Moderator) unless
 * its power levels name them.
 */
export function canEditPacks(room: Room, userId: string): PackWriteResult {
    return {
        stable: room.currentState.maySendStateEvent(ImagePackEventType.Stable, userId),
        unstable: room.currentState.maySendStateEvent(ImagePackEventType.Unstable, userId),
    };
}

function randomSuffix(): string {
    return secureRandomString(6).toLowerCase();
}

/**
 * A state key for a new pack: its name made safe, and a random part so that two packs named alike don't meet.
 */
export function packStateKey(name: string): string {
    const slug = name
        .normalize("NFKD")
        .replace(/\p{Mn}/gu, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40);
    return `${slug || "pack"}-${randomSuffix()}`;
}

/**
 * A shortcode for a new sticker, never typed by the user: its first emoji's shortcode with a number when it is taken,
 * such as `smiley_cat_2`, or a random one without emoji. Other clients search stickers by it and fall back to it as
 * the text.
 */
export function stickerShortcode(emoji: string[], taken: ReadonlySet<string>): string {
    const first = emoji[0];
    const name = first && (getEmojiFromUnicode(first) ?? getEmojiFromUnicode(normalizeEmoji(first)))?.shortcodes[0];
    const base = name?.replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 90);
    if (!base || !isValidShortcode(base)) {
        let random: string;
        do random = `sticker_${randomSuffix()}`;
        while (taken.has(random));
        return random;
    }
    if (!taken.has(base)) return base;
    let count = 2;
    while (taken.has(`${base}_${count}`)) count++;
    return `${base}_${count}`;
}

/**
 * The content with every image numbered in its current order (MSC4389), as clients editing a pack should do. Entries
 * Telement can't read stay as they are.
 */
function numberImages(content: ImagePackContent): ImagePackContent {
    const images: Record<string, ImagePackImage> = { ...content.images };
    parseImagePackContent(content)?.images.forEach((image, order) => {
        images[image.shortcode] = { ...image.content, [IMAGE_ORDER_FIELD]: order };
    });
    return { ...content, images };
}

function withNewStickers(content: ImagePackContent, stickers: NewSticker[]): ImagePackContent {
    const images: Record<string, ImagePackImage> = { ...content.images };
    const taken = new Set(Object.keys(images));
    const last = Math.max(-1, ...(parseImagePackContent(content)?.images.map((image) => image.order) ?? []));
    stickers.forEach(({ url, info, emoji }, index) => {
        const shortcode = stickerShortcode(emoji, taken);
        taken.add(shortcode);
        images[shortcode] = { ...withStickerEmoji({ url, info }, emoji), [IMAGE_ORDER_FIELD]: last + 1 + index };
    });
    return { ...content, images };
}

/**
 * The content of a new pack, as {@link ImagePackWriter.createPack} writes it: its stickers in order, each named after
 * its first emoji (see {@link stickerShortcode}).
 */
export function newPackContent({ name, avatarUrl, stickers = [], meta }: NewPack): ImagePackContent {
    const pack: ImagePackMeta = {
        ...meta,
        display_name: name,
        ...(avatarUrl ? { avatar_url: avatarUrl } : {}),
        usage: ["sticker"],
    };
    return withNewStickers({ images: {}, pack }, stickers);
}

function waitForRoom(client: MatrixClient, roomId: string): Promise<Room> {
    const room = client.getRoom(roomId);
    if (room) return Promise.resolve(room);
    return new Promise((resolve) => {
        const onRoom = (room: Room): void => {
            if (room.roomId !== roomId) return;
            client.off(ClientEvent.Room, onRoom);
            resolve(room);
        };
        client.on(ClientEvent.Room, onRoom);
    });
}

/**
 * Writes sticker packs and the list of enabled packs, each under both its stable and its unstable name, so that every
 * client sees the change. It reads what it changes right before writing, so that a change another device made
 * meanwhile is kept.
 */
export class ImagePackWriter {
    private static readonly writers = new WeakMap<MatrixClient, ImagePackWriter>();

    private creatingRoom?: Promise<Room>;

    private constructor(private readonly client: MatrixClient) {}

    /**
     * The writer of the client's user.
     */
    public static of(client: MatrixClient): ImagePackWriter {
        let writer = ImagePackWriter.writers.get(client);
        if (!writer) {
            writer = new ImagePackWriter(client);
            ImagePackWriter.writers.set(client, writer);
        }
        return writer;
    }

    /**
     * The user's pack room, created when they make or add their first pack. It is private, its encryption is left to
     * the server (state events, which hold the packs, aren't encrypted either way), and only its creator may send
     * anything in it. Being invite-only with one member, it can't be joined again once left, as its topic says. It has
     * no avatar, and is low priority, so that clients that show it as a chat put it out of the way.
     */
    public async getOrCreatePackRoom(): Promise<Room> {
        const existing = findOwnPackRooms(this.client).find((room) => !isSharedPackRoom(room));
        if (existing) return existing;
        this.creatingRoom ??= this.createPackRoom().finally(() => {
            this.creatingRoom = undefined;
        });
        return this.creatingRoom;
    }

    private async createPackRoom(): Promise<Room> {
        const { room_id: roomId } = await this.client.createRoom({
            name: PACK_ROOM_NAME,
            topic: PACK_ROOM_TOPIC,
            preset: Preset.PrivateChat,
            visibility: Visibility.Private,
            creation_content: { type: ImagePackRoomType.Unstable },
            initial_state: [
                { type: EventType.RoomGuestAccess, state_key: "", content: { guest_access: GuestAccess.Forbidden } },
                {
                    type: EventType.RoomHistoryVisibility,
                    state_key: "",
                    content: { history_visibility: HistoryVisibility.Joined },
                },
            ],
            // No messages, as in spaces (MSC4476). The creator's own level is the server's to set, as room version 12
            // doesn't let creators be listed.
            power_level_content_override: { events_default: 100, state_default: 100, invite: 100 },
        });
        // Only other clients show the room, and the packs work without the tag, so a failure is no reason to stop
        this.client
            .setRoomTag(roomId, DefaultTagID.LowPriority, {})
            .catch((e) => logger.warn("Failed to make the sticker pack room low priority", e));
        return waitForRoom(this.client, roomId);
    }

    private async createSharedPackRoom(pack: ImagePack): Promise<Room> {
        const avatarUrl = pack.content.pack?.avatar_url;
        const { room_id: roomId } = await this.client.createRoom({
            name: pack.name,
            topic: SHARED_PACK_ROOM_TOPIC,
            // Public to join, guests forbidden, but not listed in the server's room directory
            preset: Preset.PublicChat,
            visibility: Visibility.Private,
            creation_content: { type: ImagePackRoomType.Unstable, [SHARED_PACK_ROOM_FIELD]: true },
            initial_state: avatarUrl
                ? [{ type: EventType.RoomAvatar, state_key: "", content: { url: avatarUrl } }]
                : [],
            power_level_content_override: { events_default: 100, state_default: 100, invite: 100 },
        });
        this.client
            .setRoomTag(roomId, DefaultTagID.LowPriority, {})
            .catch((e) => logger.warn("Failed to make a shared sticker pack's room low priority", e));
        return waitForRoom(this.client, roomId);
    }

    /**
     * Shares a pack the user made: moves it into a public room of its own, which only they may change, and uploads
     * its snapshot, which stickers sent from it and links to it name, so that Telement shows the pack without joining
     * its room. The pack keeps its place among the enabled ones, and the recent and favorite stickers from it follow
     * it. A pack whose room was made to share it, and which stopped being shared, is shared again in place.
     *
     * @returns where the pack is shared from.
     */
    public async sharePack(pack: ImagePack): Promise<PackLocation> {
        const { roomId, stateKey } = pack;
        if (roomId === undefined || stateKey === undefined) throw new Error("Only a pack in a room can be shared");
        if (isSharedPackRoom(this.client.getRoom(roomId))) {
            await this.client.sendStateEvent(roomId, EventType.RoomJoinRules, { join_rule: JoinRule.Public }, "");
            await this.updatePack(roomId, stateKey, (content) => content, { shared: true });
            return { roomId, stateKey };
        }

        const room = await this.createSharedPackRoom(pack);
        const to = { roomId: room.roomId, stateKey };
        await this.writePack(to.roomId, stateKey, structuredClone(pack.content), { shared: true });
        await this.writeEnabledRooms((rooms) => {
            const entry = rooms[roomId]?.[stateKey];
            if (!entry) return false;
            rooms[to.roomId] = { ...rooms[to.roomId], [stateKey]: entry };
        });
        await moveStickerSources(this.client, { roomId, stateKey }, to);
        await this.deletePack(roomId, stateKey);
        return to;
    }

    /**
     * Stops sharing a pack: its room becomes invite-only, so no one else can join it, and the pack stops naming its
     * snapshot, so stickers sent from it no longer name the pack. Those who added it keep their copies, and stickers
     * already sent still show the snapshot they name.
     */
    public async stopSharing(pack: ImagePack): Promise<void> {
        const { roomId, stateKey } = pack;
        if (roomId === undefined || stateKey === undefined) return;
        await this.client.sendStateEvent(roomId, EventType.RoomJoinRules, { join_rule: JoinRule.Invite }, "");
        await this.updatePack(roomId, stateKey, (content) => content, { shared: false });
    }

    /**
     * Closes the room a deleted pack was shared from, which holds nothing else: no one else may join it, and the user
     * leaves it. A failure leaves an empty room, so it is only logged.
     */
    private async closeSharedPackRoom(roomId: string): Promise<void> {
        try {
            await this.client.sendStateEvent(roomId, EventType.RoomJoinRules, { join_rule: JoinRule.Invite }, "");
            await this.client.leave(roomId);
        } catch (e) {
            logger.warn("Failed to close the room of a deleted shared sticker pack", e);
        }
    }

    /**
     * For a pack in a room made to share it, its content naming a new snapshot while it is shared, or naming none once
     * it isn't. Deleted packs and other rooms' packs are written as they are.
     */
    private async withSnapshot(
        room: Room | null,
        stateKey: string,
        content: ImagePackContent,
        shared = !!room && isReferenceablePackRoom(room),
    ): Promise<ImagePackContent> {
        if (!room || !isSharedPackRoom(room) || content.images === undefined) return content;
        const meta = omit(content.pack, PACK_SNAPSHOT_FIELD);
        if (!shared) return { ...content, pack: meta };
        const via = packRoomVia(room);
        if (via.length === 0) via.push(this.client.getDomain()!);
        const url = await uploadPackSnapshot(this.client, { roomId: room.roomId, stateKey, via, content });
        return { ...content, pack: { ...meta, [PACK_SNAPSHOT_FIELD]: { url, via } } };
    }

    /**
     * Where a copy says its pack came from beyond its room and state key: for a shared pack, the servers to join its
     * room through and its snapshot, so that stickers sent from the copy name the original.
     */
    private sharedOrigin(pack: ImagePack): Pick<PackSourceReference, "via" | typeof PACK_SNAPSHOT_FIELD> {
        if (pack.source === ImagePackSource.Snapshot && pack.snapshot) {
            return { via: pack.snapshot.via, [PACK_SNAPSHOT_FIELD]: pack.snapshot.url };
        }
        const room = pack.roomId === undefined ? null : this.client.getRoom(pack.roomId);
        if (room?.getMyMembership() !== KnownMembership.Join || !isReferenceablePackRoom(room)) return {};
        return { via: packRoomVia(room), ...(pack.snapshot && { [PACK_SNAPSHOT_FIELD]: pack.snapshot.url }) };
    }

    /**
     * Creates a pack in the user's pack room, creating the room first if need be, and enables it in every room. Given a
     * room, it creates the pack there instead, as one of that room's own packs, which its members see while they are in
     * it, and enables nothing.
     *
     * @throws PackTooLargeError if the pack is larger than {@link MAX_PACK_CONTENT_BYTES}
     * @throws PackPermissionError if the user may not change the room's packs
     */
    public async createPack(pack: NewPack, roomId?: string): Promise<CreatedPack> {
        const target = roomId ?? (await this.getOrCreatePackRoom()).roomId;
        const stateKey = packStateKey(pack.name);
        const content = newPackContent(pack);
        await this.writePack(target, stateKey, content);
        if (roomId === undefined) await this.enablePack(target, stateKey);
        return { roomId: target, stateKey, content };
    }

    /**
     * Adds a pack from elsewhere, or the legacy personal pack, to the user's own: a copy of its stickers in their pack
     * room, enabled in every room. The copy keeps the pack's name, icon and attribution, and names the pack it came
     * from, so that pack shows as added. The owner's later changes don't reach it.
     *
     * @param pack - The pack to copy.
     * @param name - The copy's name, for a pack without one; by default the pack's.
     * @throws PackTooLargeError if the copy would be larger than {@link MAX_PACK_CONTENT_BYTES}
     */
    public async copyPack(pack: ImagePack, name = pack.name ?? ""): Promise<PackLocation> {
        const room = await this.getOrCreatePackRoom();
        const firstSticker = pack.stickers[0]?.url;
        const meta: ImagePackMeta = {
            ...omit(pack.content.pack, "display_name", "avatar_url", "usage", PACK_SOURCE_FIELD, PACK_SNAPSHOT_FIELD),
            display_name: name,
            usage: ["sticker"],
        };
        // An icon the pack shows only because it is its first sticker follows the copy's own first sticker instead
        if (pack.avatarUrl && pack.avatarUrl !== firstSticker) meta.avatar_url = pack.avatarUrl;
        if (pack.roomId !== undefined && pack.stateKey !== undefined) {
            meta[PACK_SOURCE_FIELD] = { room_id: pack.roomId, state_key: pack.stateKey, ...this.sharedOrigin(pack) };
        }
        // Only the stickers, without the per-image usage only unstable copies had, as Telement's own packs are
        const images: Record<string, ImagePackImage> = Object.fromEntries(
            pack.stickers.map((image) => [image.shortcode, { ...omit(image.content, "usage"), url: image.url }]),
        );
        const stateKey = packStateKey(name);
        await this.writePack(room.roomId, stateKey, numberImages({ images, pack: meta }));
        await this.enablePack(room.roomId, stateKey);
        return { roomId: room.roomId, stateKey };
    }

    /**
     * Writes a pack's content as it is, under both names: the stable copy first, then the unstable one, retried once
     * if it fails. A newer copy wins when packs are read, so a failure in between leaves the new content readable.
     *
     * @throws PackTooLargeError if the content is larger than {@link MAX_PACK_CONTENT_BYTES}
     * @throws PackPermissionError if the user may change neither copy
     */
    public async writePack(
        roomId: string,
        stateKey: string,
        content: ImagePackContent,
        { shared }: PackWriteOptions = {},
    ): Promise<PackWriteResult> {
        assertPackFits(content);
        const room = this.client.getRoom(roomId);
        content = await this.withSnapshot(room, stateKey, content, shared);
        assertPackFits(content);

        const allowed = room ? canEditPacks(room, this.client.getSafeUserId()) : { stable: false, unstable: false };
        const types = [ImagePackEventType.Stable, ImagePackEventType.Unstable].filter((type) =>
            type === ImagePackEventType.Stable ? allowed.stable : allowed.unstable,
        );
        if (types.length === 0) throw new PackPermissionError(roomId);

        const [first, second] = types;
        await this.client.sendStateEvent(roomId, first, content, stateKey);
        let wroteSecond = false;
        if (second) {
            for (let attempt = 1; attempt <= 2 && !wroteSecond; attempt++) {
                try {
                    await this.client.sendStateEvent(roomId, second, content, stateKey);
                    wroteSecond = true;
                } catch (e) {
                    logger.warn(`Failed to write the ${second} copy of a sticker pack (attempt ${attempt})`, e);
                }
            }
        }
        return {
            stable: first === ImagePackEventType.Stable,
            unstable: first === ImagePackEventType.Unstable || wroteSecond,
        };
    }

    /**
     * Changes a pack from its newest content, read right before writing, and numbers its images in order. The edit
     * gets a copy it may change.
     */
    public async updatePack(
        roomId: string,
        stateKey: string,
        edit: (content: ImagePackContent) => ImagePackContent,
        options?: PackWriteOptions,
    ): Promise<PackWriteResult> {
        const room = this.client.getRoom(roomId);
        const event =
            room &&
            pickPackCopy(
                room.currentState.getStateEvents(ImagePackEventType.Stable, stateKey),
                room.currentState.getStateEvents(ImagePackEventType.Unstable, stateKey),
            );
        const current = (event && parseImagePackEvent(event)?.content) ?? { images: {} };
        return this.writePack(roomId, stateKey, numberImages(edit(structuredClone(current))), options);
    }

    /**
     * Writes a new pack's content over a pack, as updating a set imported before does: its stickers, name and icon
     * become the new ones, while the pack keeps its place, under the same state key, and what else its `pack` part holds
     * that the new content doesn't name, such as another app's fields. It is enabled again if it was disabled meanwhile,
     * so that the user sees the update.
     */
    public async replacePack(roomId: string, stateKey: string, pack: NewPack): Promise<PackWriteResult> {
        const result = await this.updatePack(roomId, stateKey, (content) =>
            newPackContent({
                ...pack,
                meta: { ...omit(content.pack, "display_name", "avatar_url", "usage"), ...pack.meta },
            }),
        );
        await this.enablePack(roomId, stateKey);
        return result;
    }

    /**
     * Adds stickers at the end of a pack.
     */
    public addStickers(roomId: string, stateKey: string, stickers: NewSticker[]): Promise<PackWriteResult> {
        return this.updatePack(roomId, stateKey, (content) => withNewStickers(content, stickers));
    }

    /**
     * Removes stickers from a pack by shortcode.
     */
    public removeStickers(roomId: string, stateKey: string, shortcodes: string[]): Promise<PackWriteResult> {
        return this.updatePack(roomId, stateKey, (content) => {
            const images = { ...content.images };
            for (const shortcode of shortcodes) delete images[shortcode];
            return { ...content, images };
        });
    }

    /**
     * Renames a pack, keeping the rest of its `pack` part.
     */
    public renamePack(roomId: string, stateKey: string, name: string): Promise<PackWriteResult> {
        return this.updatePack(roomId, stateKey, (content) => ({
            ...content,
            pack: { ...content.pack, display_name: name },
        }));
    }

    /**
     * Deletes a pack: empty content under both names, as other clients delete packs, and no longer enabled.
     */
    public async deletePack(roomId: string, stateKey: string): Promise<void> {
        await this.writePack(roomId, stateKey, {});
        await this.disablePack(roomId, stateKey);
        if (isSharedPackRoom(this.client.getRoom(roomId))) await this.closeSharedPackRoom(roomId);
    }

    /**
     * Enables a pack in every room, keeping what the account data already keeps for it.
     */
    public enablePack(roomId: string, stateKey: string): Promise<void> {
        return this.writeEnabledRooms((rooms) => {
            rooms[roomId] = { ...rooms[roomId], [stateKey]: rooms[roomId]?.[stateKey] ?? {} };
        });
    }

    /**
     * Disables a pack in every room, and drops its room from the list when no other pack of it is left.
     */
    public disablePack(roomId: string, stateKey: string): Promise<void> {
        return this.writeEnabledRooms((rooms) => {
            const packs = rooms[roomId];
            if (!packs || !(stateKey in packs)) return false;
            delete packs[stateKey];
            if (Object.keys(packs).length === 0) delete rooms[roomId];
        });
    }

    /**
     * Puts the enabled packs in this order, as MSC4377 orders them (`com.enovale.msc4377.order`, compared as text), so
     * that every client offers them so. Packs not named keep their place after them, as packs without an order do.
     */
    public reorderEnabledPacks(order: PackLocation[]): Promise<void> {
        const width = String(order.length).length;
        return this.writeEnabledRooms((rooms) => {
            let changed = false;
            order.forEach(({ roomId, stateKey }, index) => {
                const entry = rooms[roomId]?.[stateKey];
                const position = String(index).padStart(width, "0");
                if (!entry || entry[PACK_ORDER_FIELD] === position) return;
                rooms[roomId][stateKey] = { ...entry, [PACK_ORDER_FIELD]: position };
                changed = true;
            });
            if (!changed) return false;
        });
    }

    /**
     * Changes the merged list of enabled packs and writes it under both names, each keeping its other keys. A name
     * whose list already matches isn't written, and nothing is when the change returns false.
     */
    private async writeEnabledRooms(change: (rooms: EnabledRooms) => false | void): Promise<void> {
        const rooms = readEnabledRooms(this.client);
        if (change(rooms) === false) return;
        await Promise.all(
            [ImagePackRoomsEventType.Stable, ImagePackRoomsEventType.Unstable].map(async (type) => {
                const content = this.client.getAccountData(type)?.getContent() ?? {};
                if (isEqual(content.rooms, rooms)) return;
                await this.client.setAccountData(type, { ...content, rooms });
            }),
        );
    }
}
