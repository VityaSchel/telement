/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    ClientEvent,
    EventType,
    type IContent,
    KnownMembership,
    type MatrixClient,
    MatrixEvent,
    type Room,
    RoomEvent,
    RoomStateEvent,
    TypedEventEmitter,
} from "matrix-js-sdk/src/matrix";

import SettingsStore from "../../settings/SettingsStore";
import {
    BRIDGED_STICKER_FIELD,
    type ImagePackContent,
    ImagePackEventType,
    ImagePackRoomsEventType,
    ImageSourcePacksField,
    LEGACY_USER_PACK_EVENT_TYPE,
    PACK_SNAPSHOT_FIELD,
} from "./imagePackEvents";
import { type EnabledPackRef, enabledPackRefs, readEnabledRooms } from "./enabledPacks";
import { findOwnPackRooms, isReferenceablePackRoom } from "./imagePackRoom";
import { buildPackLink } from "./packLink";
import { packRoomVia } from "./packRoomVia";
import type { PackSnapshot } from "./packSnapshot";
import {
    FAVORITE_STICKERS_EVENT_TYPE,
    getFavoriteStickers,
    getRecentStickers,
    RECENT_STICKERS_EVENT_TYPE,
    type StickerEntry,
} from "./stickerCollections";
import {
    isStickerImage,
    type PackImage,
    type ParsedImagePack,
    parseImagePackEvent,
    pickPackCopy,
} from "./parseImagePack";
import { stickerImageUrl } from "./stickerAnimation";

/**
 * Where a pack was found, in the order the spec lists its sources.
 */
export enum ImagePackSource {
    /** Enabled in every room through `m.image_pack.rooms` or `im.ponies.emote_rooms`, as the user's own packs are. */
    Enabled = "enabled",
    /** A pack of the room being looked at, or of another room the user is in. */
    Room = "room",
    /** A pack of the room's canonical space, or of that space's, up the chain. */
    Space = "space",
    /** The personal pack of `im.ponies.user_emotes`, kept by apps that predate the spec. */
    Legacy = "legacy",
    /** A shared pack shown from its snapshot, in a room the user isn't in. */
    Snapshot = "snapshot",
}

/**
 * What a pack is to the user, which says what they can do with it.
 */
export enum StickerPackStatus {
    /** A pack the user made, in their own pack room: they can edit it, and deleting it asks first. */
    Created = "created",
    /** The user's copy of a pack from elsewhere, in their own pack room: removing it deletes the copy. */
    Copy = "copy",
    /** A pack from elsewhere the user has a copy of: it shows as added, and removing it deletes the copy. */
    Added = "added",
    /** A pack from elsewhere enabled in every room, as other clients enable packs: removing it disables it. */
    Enabled = "enabled",
    /** A pack the user can read but hasn't added: adding it copies it into their own pack room. */
    Available = "available",
    /** The legacy personal pack of older apps: moving it copies it into the user's own pack room. */
    Legacy = "legacy",
}

/**
 * A sticker pack as Telement shows it.
 */
export interface ImagePack {
    /** Unique among the packs the store reads, and the same for the same pack whatever its source. */
    key: string;
    source: ImagePackSource;
    /** The room holding the pack; absent for the legacy personal pack. */
    roomId?: string;
    /** The pack's state key in its room; absent for the legacy personal pack. */
    stateKey?: string;
    /** Whether it is in one of the user's own pack rooms. */
    own: boolean;
    /** The pack's name, else its room's; absent only for a legacy pack without one. */
    name?: string;
    /** The pack's icon, else its room's avatar, else its first sticker (a video sticker's still). */
    avatarUrl?: string;
    attribution?: string;
    /** For the user's copy of a pack from elsewhere, the pack it was copied from. */
    copiedFrom?: ParsedImagePack["copiedFrom"];
    /** For a shared pack, its latest snapshot and the servers to join its room through. */
    snapshot?: { url: string; via: string[] };
    /** Its images offered as stickers, in order. */
    stickers: PackImage[];
    /** The content read, which an edit starts from so that other clients' keys stay. */
    content: ImagePackContent;
    /** The event read, so that an editor can tell when the pack changed meanwhile. */
    event: MatrixEvent;
}

/**
 * A pack enabled in every room, and the pack itself if Telement can read it. It can't when the user isn't in its room,
 * as room state can't be read from outside, or when the pack was deleted.
 */
export interface EnabledPack extends EnabledPackRef {
    pack?: ImagePack;
}

/**
 * The pack a sticker names as its source (MSC4459).
 */
export interface StickerPackReference {
    roomId: string;
    stateKey: string;
    shortcode?: string;
    /** Servers to join the pack's room through. */
    via: string[];
    /** The pack's snapshot, which Telement shows the pack from without joining its room. */
    snapshot?: string;
}

/**
 * Where a sticker sent in a room came from.
 */
export type StickerPackLookup =
    /** A pack Telement can read, with the sticker in it. */
    | { kind: "pack"; pack: ImagePack; sticker: PackImage }
    /** The pack the sticker names, in a room the user isn't in. MSC4459 names only public or knockable rooms. */
    | ({ kind: "unreadable" } & StickerPackReference)
    /** A link to the pack elsewhere, such as Telegram's for a sticker bridged from there. */
    | { kind: "link"; url: string }
    | { kind: "none" };

export enum ImagePackStoreEvent {
    Update = "update",
}

type ImagePackStoreEventHandlerMap = {
    [ImagePackStoreEvent.Update]: () => void;
};

/** How far up the canonical space chain packs are read, as the spec asks for a limit. */
const MAX_SPACE_DEPTH = 3;
/** Where Element keeps account-level settings, such as whether the legacy personal pack was moved. */
const ACCOUNT_SETTINGS_EVENT_TYPE = "im.vector.web.settings";
const LEGACY_PACK_KEY = "legacy";
const PACK_EVENT_TYPES = new Set<string>([ImagePackEventType.Stable, ImagePackEventType.Unstable]);
const ACCOUNT_DATA_TYPES = new Set<string>([
    ImagePackRoomsEventType.Stable,
    ImagePackRoomsEventType.Unstable,
    LEGACY_USER_PACK_EVENT_TYPE,
    RECENT_STICKERS_EVENT_TYPE,
    FAVORITE_STICKERS_EVENT_TYPE,
    ACCOUNT_SETTINGS_EVENT_TYPE,
]);

/**
 * The key of a room's pack, unique whatever its room ID and state key contain.
 */
export function imagePackKey(roomId: string, stateKey: string): string {
    return JSON.stringify([roomId, stateKey]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function compareText(a: string, b: string): number {
    if (a === b) return 0;
    return a < b ? -1 : 1;
}

function comparePacksByName(a: ImagePack, b: ImagePack): number {
    return (a.name ?? "").localeCompare(b.name ?? "") || compareText(a.key, b.key);
}

function compareEnabledPacks(a: EnabledPack, b: EnabledPack): number {
    // MSC4377's order first; then by name, the packs Telement can't read last
    if (a.order !== undefined || b.order !== undefined) {
        if (a.order === undefined) return 1;
        if (b.order === undefined) return -1;
        if (a.order !== b.order) return compareText(a.order, b.order);
    }
    if (a.pack && b.pack) return comparePacksByName(a.pack, b.pack);
    if (a.pack || b.pack) return a.pack ? -1 : 1;
    return compareText(imagePackKey(a.roomId, a.stateKey), imagePackKey(b.roomId, b.stateKey));
}

function readPackReference(content: IContent, url: string): StickerPackReference | null {
    for (const field of [ImageSourcePacksField.Stable, ImageSourcePacksField.Unstable]) {
        const references = content[field];
        const reference = isRecord(references) ? references[url] : undefined;
        if (!isRecord(reference)) continue;
        const { room_id: roomId, state_key: stateKey, shortcode, via, [PACK_SNAPSHOT_FIELD]: snapshot } = reference;
        if (typeof roomId !== "string" || typeof stateKey !== "string") continue;
        return {
            roomId,
            stateKey,
            shortcode: typeof shortcode === "string" ? shortcode : undefined,
            via: Array.isArray(via) ? via.filter((server): server is string => typeof server === "string") : [],
            ...(typeof snapshot === "string" && snapshot.startsWith("mxc://") && { snapshot }),
        };
    }
    return null;
}

function readPackLink(content: IContent): string | undefined {
    const bridged = isRecord(content.info) ? content.info[BRIDGED_STICKER_FIELD] : undefined;
    const link = isRecord(bridged) ? bridged.pack_url : undefined;
    if (typeof link !== "string") return undefined;
    try {
        return ["https:", "http:"].includes(new URL(link).protocol) ? link : undefined;
    } catch {
        return undefined;
    }
}

interface CachedPack {
    pack: ImagePack;
    roomName: string;
    roomAvatarUrl: string | null;
}

/**
 * The sticker packs the user can use, kept up to date, with their recent and favorite stickers. Packs come from, in
 * the spec's order: the packs enabled in every room (the user's own among them), the room being looked at, its
 * canonical space chain, and the legacy personal pack of older apps. It tells of every change with
 * {@link ImagePackStoreEvent.Update}.
 */
export class ImagePackStore extends TypedEventEmitter<ImagePackStoreEvent, ImagePackStoreEventHandlerMap> {
    private static readonly stores = new WeakMap<MatrixClient, ImagePackStore>();

    private updates = 0;
    private ownRooms?: Room[];
    private readonly builtPacks = new Map<string, CachedPack>();
    private legacy?: { event: MatrixEvent; pack?: ImagePack };

    private constructor(private readonly client: MatrixClient) {
        super();
        client.on(ClientEvent.AccountData, this.onAccountData);
        client.on(RoomStateEvent.Events, this.onRoomStateEvent);
        client.on(ClientEvent.Room, this.onRoomsChanged);
        client.on(RoomEvent.MyMembership, this.onRoomsChanged);
        client.on(RoomEvent.Name, this.onRoomName);
    }

    /**
     * The store of the client's user, which starts listening the first time it is asked for.
     */
    public static of(client: MatrixClient): ImagePackStore {
        let store = ImagePackStore.stores.get(client);
        if (!store) {
            store = new ImagePackStore(client);
            ImagePackStore.stores.set(client, store);
        }
        return store;
    }

    /**
     * Stops listening to the client. The next {@link of} starts a new store.
     */
    public destroy(): void {
        this.client.off(ClientEvent.AccountData, this.onAccountData);
        this.client.off(RoomStateEvent.Events, this.onRoomStateEvent);
        this.client.off(ClientEvent.Room, this.onRoomsChanged);
        this.client.off(RoomEvent.MyMembership, this.onRoomsChanged);
        this.client.off(RoomEvent.Name, this.onRoomName);
        this.removeAllListeners();
        ImagePackStore.stores.delete(this.client);
    }

    /**
     * Grows with every update the store tells of, so view models can tell whether anything changed.
     */
    public get version(): number {
        return this.updates;
    }

    /**
     * The user's own pack rooms, the oldest first. New packs go to the first.
     */
    public getOwnPackRooms(): Room[] {
        this.ownRooms ??= findOwnPackRooms(this.client);
        return this.ownRooms;
    }

    /**
     * The packs with stickers to offer in a room, each once, in the spec's order of sources: enabled packs by their
     * MSC4377 order and then name, the room's packs, its canonical spaces' packs, then the legacy personal pack until
     * the user moves it into their own packs. A pack the user has a copy of is offered as the copy only.
     */
    public getStickerPacks(roomId?: string): ImagePack[] {
        const enabled = this.getEnabledPacks();
        const copied = new Set(
            enabled.flatMap(({ pack }) =>
                pack?.own && pack.copiedFrom ? [imagePackKey(pack.copiedFrom.roomId, pack.copiedFrom.stateKey)] : [],
            ),
        );
        const packs = new Map<string, ImagePack>();
        const add = (pack: ImagePack | undefined): void => {
            if (pack && pack.stickers.length > 0 && !packs.has(pack.key) && !copied.has(pack.key)) {
                packs.set(pack.key, pack);
            }
        };

        for (const { pack } of enabled) add(pack);
        const room = roomId ? this.readableRoom(roomId) : undefined;
        if (room) {
            this.roomPacks(room, ImagePackSource.Room).forEach(add);
            for (const space of this.canonicalSpaceChain(room)) {
                this.roomPacks(space, ImagePackSource.Space).forEach(add);
            }
        }
        if (!SettingsStore.getValue("Stickers.legacyPackMoved")) add(this.legacyPack());
        return [...packs.values()];
    }

    /**
     * The legacy personal pack of `im.ponies.user_emotes`, if there is one with stickers, whether or not the user moved
     * it into their own packs.
     */
    public getLegacyPack(): ImagePack | undefined {
        const pack = this.legacyPack();
        return pack && pack.stickers.length > 0 ? pack : undefined;
    }

    /**
     * The user's copy of a pack from elsewhere, if they added it.
     */
    public findCopy(roomId: string, stateKey: string): ImagePack | undefined {
        return this.getOwnPacks().find(
            (pack) => pack.copiedFrom?.roomId === roomId && pack.copiedFrom.stateKey === stateKey,
        );
    }

    /**
     * What a pack is to the user, which says whether it can be added, removed, deleted or moved.
     */
    public getPackStatus(pack: ImagePack): StickerPackStatus {
        if (pack.source === ImagePackSource.Legacy) return StickerPackStatus.Legacy;
        if (pack.own) return pack.copiedFrom ? StickerPackStatus.Copy : StickerPackStatus.Created;
        if (pack.roomId === undefined || pack.stateKey === undefined) return StickerPackStatus.Available;
        if (this.findCopy(pack.roomId, pack.stateKey)) return StickerPackStatus.Added;
        if (this.isPackEnabled(pack.roomId, pack.stateKey)) return StickerPackStatus.Enabled;
        return StickerPackStatus.Available;
    }

    /**
     * Every pack enabled in every room, in order, including those Telement can't read.
     */
    public getEnabledPacks(): EnabledPack[] {
        return enabledPackRefs(readEnabledRooms(this.client))
            .map((ref) => {
                const room = this.readableRoom(ref.roomId);
                return { ...ref, pack: room ? this.roomPack(room, ref.stateKey, ImagePackSource.Enabled) : undefined };
            })
            .sort(compareEnabledPacks);
    }

    /**
     * The packs in the user's own pack rooms, enabled or not, by name.
     */
    public getOwnPacks(): ImagePack[] {
        const enabled = readEnabledRooms(this.client);
        return this.getOwnPackRooms()
            .flatMap((room) =>
                this.packStateKeys(room).map((stateKey) =>
                    this.roomPack(
                        room,
                        stateKey,
                        enabled[room.roomId]?.[stateKey] ? ImagePackSource.Enabled : ImagePackSource.Room,
                    ),
                ),
            )
            .filter((pack): pack is ImagePack => pack !== undefined)
            .sort(comparePacksByName);
    }

    /**
     * The stickers the user sent last, newest first.
     */
    public getRecentStickers(): StickerEntry[] {
        return getRecentStickers(this.client);
    }

    /**
     * The user's favorite stickers, newest first.
     */
    public getFavoriteStickers(): StickerEntry[] {
        return getFavoriteStickers(this.client);
    }

    /**
     * A room's pack, if Telement can read it: the user is in its room, and it has stickers or had them.
     */
    public getPack(roomId: string, stateKey: string): ImagePack | undefined {
        const room = this.readableRoom(roomId);
        if (!room) return undefined;
        const source = this.isPackEnabled(roomId, stateKey) ? ImagePackSource.Enabled : ImagePackSource.Room;
        return this.roomPack(room, stateKey, source);
    }

    /**
     * A room's own packs, by name, those without stickers too, so that whoever may change them can fill them. None
     * when the user isn't in the room.
     */
    public getRoomPacks(roomId: string): ImagePack[] {
        const room = this.readableRoom(roomId);
        return room ? this.roomPacks(room, ImagePackSource.Room) : [];
    }

    /**
     * Whether a pack is enabled in every room, under either account data name.
     */
    public isPackEnabled(roomId: string, stateKey: string): boolean {
        return readEnabledRooms(this.client)[roomId]?.[stateKey] !== undefined;
    }

    /**
     * Where a sticker came from, for its pack's preview: the pack the sticker names (MSC4459), else the first pack
     * Telement can read that has its image (the room's sources first, then the user's own packs, then any room the
     * user is in), else a link to its pack elsewhere.
     *
     * @param content - The content of the `m.sticker` event.
     * @param roomId - The room it was sent in.
     */
    public findPackForSticker(content: IContent, roomId?: string): StickerPackLookup {
        const url = typeof content.url === "string" ? content.url : undefined;
        if (!url) return { kind: "none" };

        const reference = readPackReference(content, url);
        if (reference) {
            if (!this.readableRoom(reference.roomId)) return { kind: "unreadable", ...reference };
            const pack = this.getPack(reference.roomId, reference.stateKey);
            const sticker = pack?.stickers.find((image) => image.url === url);
            if (pack && sticker) return { kind: "pack", pack, sticker };
        }

        for (const pack of this.searchablePacks(roomId)) {
            const sticker = pack.stickers.find((image) => image.url === url);
            if (sticker) return { kind: "pack", pack, sticker };
        }

        const link = readPackLink(content);
        return link ? { kind: "link", url: link } : { kind: "none" };
    }

    /**
     * A shared pack as its snapshot shows it, for a pack in a room the user isn't in.
     *
     * @param url - The snapshot's `mxc://` URL, which a copy of the pack names.
     */
    public packFromSnapshot(snapshot: PackSnapshot, url: string): ImagePack | undefined {
        const { roomId, stateKey, content, via } = snapshot;
        const event = new MatrixEvent({
            type: ImagePackEventType.Stable,
            room_id: roomId,
            state_key: stateKey,
            content,
        });
        const parsed = parseImagePackEvent(event);
        if (!parsed) return undefined;
        const key = imagePackKey(roomId, stateKey);
        const pack = this.buildPack(parsed, event, {
            key,
            source: ImagePackSource.Snapshot,
            roomId,
            stateKey,
            own: false,
        });
        pack.snapshot = { url, via };
        return pack;
    }

    /**
     * Whether a pack is shared: in a public or knockable room, which stickers sent from it name (MSC4459), or shown from
     * its snapshot.
     */
    public isPackShared(pack: ImagePack): boolean {
        if (pack.source === ImagePackSource.Snapshot) return true;
        const room = pack.roomId === undefined ? undefined : this.readableRoom(pack.roomId);
        return !!room && isReferenceablePackRoom(room);
    }

    /**
     * A matrix.to link to a shared pack, naming its snapshot, so that Telement opens the pack without joining its room
     * and other clients open the room.
     */
    public getPackLink(pack: ImagePack): string | undefined {
        if (!pack.roomId || !pack.snapshot || !this.isPackShared(pack)) return undefined;
        const room = this.readableRoom(pack.roomId);
        const via = room ? packRoomVia(room) : pack.snapshot.via;
        return buildPackLink({ roomId: pack.roomId, via, snapshot: pack.snapshot.url });
    }

    private *searchablePacks(roomId?: string): Generator<ImagePack> {
        yield* this.getStickerPacks(roomId);
        yield* this.getOwnPacks();
        for (const room of this.client.getRooms()) {
            if (room.getMyMembership() === KnownMembership.Join) yield* this.roomPacks(room, ImagePackSource.Room);
        }
    }

    private readableRoom(roomId: string): Room | undefined {
        const room = this.client.getRoom(roomId);
        return room?.getMyMembership() === KnownMembership.Join ? room : undefined;
    }

    private packStateKeys(room: Room): string[] {
        const keys = new Set<string>();
        for (const type of PACK_EVENT_TYPES) {
            for (const event of room.currentState.getStateEvents(type)) keys.add(event.getStateKey()!);
        }
        return [...keys];
    }

    private roomPacks(room: Room, source: ImagePackSource): ImagePack[] {
        return this.packStateKeys(room)
            .map((stateKey) => this.roomPack(room, stateKey, source))
            .filter((pack): pack is ImagePack => pack !== undefined)
            .sort(comparePacksByName);
    }

    private roomPack(room: Room, stateKey: string, source: ImagePackSource): ImagePack | undefined {
        const event = pickPackCopy(
            room.currentState.getStateEvents(ImagePackEventType.Stable, stateKey),
            room.currentState.getStateEvents(ImagePackEventType.Unstable, stateKey),
        );
        const parsed = event && parseImagePackEvent(event);
        if (!event || !parsed) return undefined;

        // The same objects while nothing they show changed, so that views can skip work
        const key = imagePackKey(room.roomId, stateKey);
        const cacheKey = `${source} ${key}`;
        const own = this.getOwnPackRooms().includes(room);
        const roomName = room.name;
        const roomAvatarUrl = room.getMxcAvatarUrl();
        const cached = this.builtPacks.get(cacheKey);
        if (
            cached?.pack.event === event &&
            cached.pack.own === own &&
            cached.roomName === roomName &&
            cached.roomAvatarUrl === roomAvatarUrl
        ) {
            return cached.pack;
        }

        const pack = this.buildPack(parsed, event, { key, source, roomId: room.roomId, stateKey, own });
        pack.name ??= roomName;
        pack.avatarUrl = parsed.avatarUrl ?? roomAvatarUrl ?? (pack.stickers[0] && stickerImageUrl(pack.stickers[0]));
        this.builtPacks.set(cacheKey, { pack, roomName, roomAvatarUrl });
        return pack;
    }

    private buildPack(
        parsed: ParsedImagePack,
        event: MatrixEvent,
        where: Pick<ImagePack, "key" | "source" | "roomId" | "stateKey" | "own">,
    ): ImagePack {
        const stickers = parsed.images.filter((image) => isStickerImage(image, parsed));
        return {
            ...where,
            name: parsed.displayName,
            avatarUrl: parsed.avatarUrl ?? (stickers[0] && stickerImageUrl(stickers[0])),
            attribution: parsed.attribution,
            copiedFrom: parsed.copiedFrom,
            snapshot: parsed.snapshot,
            stickers,
            content: parsed.content,
            event,
        };
    }

    private legacyPack(): ImagePack | undefined {
        const event = this.client.getAccountData(LEGACY_USER_PACK_EVENT_TYPE);
        if (!event) return undefined;
        if (this.legacy?.event !== event) {
            const parsed = parseImagePackEvent(event);
            const pack = parsed
                ? this.buildPack(parsed, event, { key: LEGACY_PACK_KEY, source: ImagePackSource.Legacy, own: false })
                : undefined;
            this.legacy = { event, pack };
        }
        return this.legacy.pack;
    }

    /**
     * The room's canonical space, that space's, and so on, while the user is in them: at most
     * {@link MAX_SPACE_DEPTH}, and each once.
     */
    private canonicalSpaceChain(room: Room): Room[] {
        const chain: Room[] = [];
        const seen = new Set([room.roomId]);
        let current = room;
        while (chain.length < MAX_SPACE_DEPTH) {
            const parent = this.canonicalParent(current);
            if (!parent || seen.has(parent.roomId)) break;
            seen.add(parent.roomId);
            chain.push(parent);
            current = parent;
        }
        return chain;
    }

    private canonicalParent(room: Room): Room | undefined {
        // A parent event needs servers to join through to count; of several canonical parents, the lowest ID first
        const parentIds = room.currentState
            .getStateEvents(EventType.SpaceParent)
            .filter((event) => {
                const { canonical, via } = event.getContent();
                return canonical === true && Array.isArray(via) && via.length > 0;
            })
            .map((event) => event.getStateKey()!)
            .sort(compareText);
        for (const parentId of parentIds) {
            const parent = this.readableRoom(parentId);
            if (parent) return parent;
        }
        return undefined;
    }

    private holdsPacks(roomId: string | undefined): boolean {
        const room = roomId ? this.client.getRoom(roomId) : null;
        return !!room && this.packStateKeys(room).length > 0;
    }

    private emitUpdate(): void {
        this.updates++;
        this.emit(ImagePackStoreEvent.Update);
    }

    private onAccountData = (event: MatrixEvent): void => {
        if (ACCOUNT_DATA_TYPES.has(event.getType())) this.emitUpdate();
    };

    private onRoomStateEvent = (event: MatrixEvent): void => {
        const type = event.getType();
        if (type === EventType.RoomCreate) this.ownRooms = undefined;
        if (PACK_EVENT_TYPES.has(type) || type === EventType.SpaceParent || type === EventType.RoomCreate) {
            this.emitUpdate();
        } else if (
            (type === EventType.RoomName || type === EventType.RoomAvatar) &&
            this.holdsPacks(event.getRoomId())
        ) {
            this.emitUpdate();
        }
    };

    private onRoomsChanged = (): void => {
        this.ownRooms = undefined;
        this.emitUpdate();
    };

    private onRoomName = (room: Room): void => {
        if (this.holdsPacks(room.roomId)) this.emitUpdate();
    };
}
