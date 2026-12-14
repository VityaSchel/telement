/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    BaseViewModel,
    type ChatListSearchItem,
    type ChatListSearchViewActions,
    type ChatListSearchViewSnapshot,
    clamp,
} from "@element-hq/web-shared-components";
import {
    EventType,
    type ISearchResults,
    KnownMembership,
    type MatrixClient,
    type Room,
} from "matrix-js-sdk/src/matrix";
import { normalize } from "matrix-js-sdk/src/utils";
import { logger } from "matrix-js-sdk/src/logger";

import { _t } from "../../../languageHandler";
import { Action } from "../../../dispatcher/actions";
import defaultDispatcher from "../../../dispatcher/dispatcher";
import { type ViewRoomPayload } from "../../../dispatcher/payloads/ViewRoomPayload";
import { type ActionPayload } from "../../../dispatcher/payloads";
import { type FocusChatListSearchPayload } from "../../../dispatcher/payloads/FocusChatListSearchPayload";
import eventSearch, { searchPagination } from "../../../Searching";
import EventIndexPeg from "../../../indexing/EventIndexPeg";
import SettingsStore from "../../../settings/SettingsStore";
import { SettingLevel } from "../../../settings/SettingLevel";
import { BreadcrumbsStore } from "../../../stores/BreadcrumbsStore";
import { MessagePreviewStore } from "../../../stores/message-preview/MessagePreviewStore";
import DMRoomMap from "../../../utils/DMRoomMap";
import { isLocalRoom } from "../../../utils/localRoom/isLocalRoom";
import { compareRoomsByRecency } from "../../../utils/room/sortRoomsByRecency";
import { DirectoryMember, startDmOnFirstMessage } from "../../../utils/direct-messages";
import { isImagePackRoom } from "../../../telement/stickers/imagePackRoom";
import { formatChatListTimestamp } from "../../../telement/room-list/formatChatListTimestamp";

/** The id of the search results' list, which the field controls. */
export const CHAT_LIST_SEARCH_RESULTS_ID = "chat-list-search-results";

/** How long after the last key the server is asked, so that typing a word asks once. */
export const SERVER_SEARCH_DELAY_MS = 350;

/** The server's people and public rooms shown until Show more, as Telegram shows its global results. */
export const GLOBAL_SHOWN = 5;

/** How many of each the server is asked for. */
const SERVER_LIMIT = 20;

/** The chats opened last that the strip shows before anything is typed. */
const RECENT_CHATS = 8;

/** The recent searches kept, as the search dialog keeps them. */
const MAX_RECENT_SEARCHES = 10;

const RECENT_SEARCHES = "SpotlightSearch.recentSearches";

/** The events that count as messages among what the server finds. */
const MESSAGE_TYPES = new Set<string>([EventType.RoomMessage, EventType.Sticker]);

/** What a result's avatar is drawn from. */
export type ChatListSearchAvatar =
    | { kind: "room"; room: Room }
    | { kind: "user"; userId: string; name: string; avatarUrl?: string }
    | { kind: "publicRoom"; roomId: string; name: string; avatarUrl?: string };

/** A result, with what opening it does. */
interface Entry {
    item: ChatListSearchItem;
    avatar: ChatListSearchAvatar;
    open: () => void;
    /** A room it puts among the recent searches. */
    recentRoomId?: string;
    /** Whether the search stays open after it, as for a message, so that the next one is a click away. */
    keepsOpen?: boolean;
}

/** The view's snapshot, with what the search field shows. */
export interface ChatListSearchState extends ChatListSearchViewSnapshot {
    /** What the field holds as typed, spaces included; {@link ChatListSearchViewSnapshot.query} is it trimmed. */
    text: string;
    /** Whether the results show in place of the chat list. */
    open: boolean;
    /** Goes up each time something asks for the search field's focus. */
    focusRequest: number;
}

/** What the search runs against. */
export interface ChatListSearchViewModelProps {
    client: MatrixClient;
}

const EMPTY: ChatListSearchState = {
    text: "",
    query: "",
    recentChats: [],
    recentSearches: [],
    chats: [],
    global: [],
    globalMore: false,
    globalLoading: false,
    messages: [],
    messagesLoading: false,
    messagesMore: false,
    messagesNotice: undefined,
    activeId: undefined,
    open: false,
    focusRequest: 0,
};

/** The chats the search finds: joined or invited, without the device's local rooms and sticker pack rooms. */
function searchableRooms(client: MatrixClient): Room[] {
    return client.getVisibleRooms().filter((room) => {
        if (isLocalRoom(room) || isImagePackRoom(room)) return false;
        const membership = room.getMyMembership();
        return membership === KnownMembership.Join || membership === KnownMembership.Invite;
    });
}

/**
 * The chat list's search, as in Telegram for macOS: the field's text and the results shown in place of the chat list.
 * Matching chats show at once; the server's people, public rooms and messages follow once typing pauses.
 */
export class ChatListSearchViewModel
    extends BaseViewModel<ChatListSearchState, ChatListSearchViewModelProps>
    implements ChatListSearchViewActions
{
    private readonly entries = new Map<string, Entry>();
    private globalEntries: Entry[] = [];
    private messageEntries: Entry[] = [];
    private globalExpanded = false;
    private messageResults?: ISearchResults;
    private serverTimer?: ReturnType<typeof setTimeout>;
    private abort?: AbortController;
    /** Goes up with each query, so that an answer to an older one is dropped. */
    private generation = 0;

    public constructor(props: ChatListSearchViewModelProps) {
        super(props, EMPTY);
        const dispatcherRef = defaultDispatcher.register(this.onAction);
        this.disposables.track(() => defaultDispatcher.unregister(dispatcherRef));
        this.disposables.track(() => this.stopServerSearch());
    }

    /** The avatar of a result, for the view's `renderAvatar`. */
    public avatarOf(id: string): ChatListSearchAvatar | undefined {
        return this.entries.get(id)?.avatar;
    }

    private readonly onAction = (payload: ActionPayload): void => {
        if (payload.action !== Action.FocusChatListSearch) return;
        this.focus();
        const { initialText } = payload as FocusChatListSearchPayload;
        if (initialText) this.setQuery(initialText);
    };

    /** Asks for the field's focus, which opens the results. */
    private focus(): void {
        this.snapshot.merge({ focusRequest: this.snapshot.current.focusRequest + 1 });
        this.openResults();
    }

    /** Shows the results, as when the field is clicked. */
    public openResults = (): void => {
        if (this.snapshot.current.open) return;
        this.snapshot.merge({ open: true });
        this.refresh();
    };

    /** The field lost the focus: an empty search closes, one with results stays, as after opening a message. */
    public onBlur = (): void => {
        if (!this.snapshot.current.query) this.close();
    };

    /** The field's text changed. */
    public setQuery = (text: string): void => {
        const query = text.trim();
        if (query === this.snapshot.current.query && this.snapshot.current.open) {
            this.snapshot.merge({ text });
            return;
        }
        this.resetServerResults();
        // Loading from the first key, so that "No results" doesn't show while the server search waits for a pause
        this.snapshot.merge({ text, query, open: true, globalLoading: !!query, messagesLoading: !!query });
        this.refresh();
        if (query) this.serverTimer = setTimeout(() => void this.searchServer(query), SERVER_SEARCH_DELAY_MS);
    };

    /** Closes the search, back to the chat list. */
    public close = (): void => {
        this.resetServerResults();
        this.entries.clear();
        this.snapshot.merge({ ...EMPTY, focusRequest: this.snapshot.current.focusRequest });
    };

    /**
     * A key in the search field. The arrow keys move through the results, Enter opens the one they reached, and
     * Escape clears the field, then closes the search.
     * @returns whether it used the key
     */
    public onKey = (key: string): boolean => {
        const { open, text, activeId } = this.snapshot.current;
        switch (key) {
            case "ArrowDown":
            case "ArrowUp": {
                this.openResults();
                const ids = this.visibleIds();
                if (!ids.length) return true;
                const index = activeId ? ids.indexOf(activeId) : -1;
                const step = key === "ArrowDown" ? 1 : -1;
                const next = index < 0 ? (step > 0 ? 0 : ids.length - 1) : clamp(index + step, 0, ids.length - 1);
                this.snapshot.merge({ activeId: ids[next] });
                return true;
            }
            case "Enter":
                if (!activeId) return false;
                this.select(activeId);
                return true;
            case "Escape":
                if (text) this.setQuery("");
                else if (open) this.close();
                else return false;
                return true;
            default:
                return false;
        }
    };

    public select = (id: string): void => {
        const entry = this.entries.get(id);
        if (!entry) return;
        if (entry.recentRoomId) this.rememberSearch(entry.recentRoomId);
        // Back to the chat list first, which then shows the chat as it opens
        if (!entry.keepsOpen) this.close();
        entry.open();
    };

    public showMoreGlobal = (): void => {
        this.globalExpanded = true;
        this.refresh();
    };

    public loadMoreMessages = (): void => {
        const results = this.messageResults;
        if (!results?.next_batch || this.snapshot.current.messagesLoading) return;
        const generation = this.generation;
        this.snapshot.merge({ messagesLoading: true });
        searchPagination(this.props.client, results)
            .then((more) => {
                if (generation !== this.generation) return;
                this.setMessages(more);
            })
            .catch((e) => {
                logger.warn("Couldn't load more messages of the chat list's search", e);
                if (generation === this.generation)
                    this.snapshot.merge({ messagesLoading: false, messagesMore: false });
            });
    };

    public clearRecentSearches = (): void => {
        void SettingsStore.setValue(RECENT_SEARCHES, null, SettingLevel.ACCOUNT, []);
        this.refresh();
    };

    private stopServerSearch(): void {
        clearTimeout(this.serverTimer);
        this.abort?.abort();
        this.abort = undefined;
    }

    private resetServerResults(): void {
        this.generation++;
        this.stopServerSearch();
        this.globalExpanded = false;
        this.globalEntries = [];
        this.messageEntries = [];
        this.messageResults = undefined;
    }

    /** Puts a room first among the recent searches, newest first as the search dialog keeps them. */
    private rememberSearch(roomId: string): void {
        const recent = [roomId, ...SettingsStore.getValue(RECENT_SEARCHES, null).filter((id) => id !== roomId)];
        void SettingsStore.setValue(RECENT_SEARCHES, null, SettingLevel.ACCOUNT, recent.slice(0, MAX_RECENT_SEARCHES));
    }

    /** The ids of the results the arrow keys go through, in the order they show. */
    private visibleIds(): string[] {
        const s = this.snapshot.current;
        const items = s.query ? [...s.chats, ...s.global, ...s.messages] : [...s.recentChats, ...s.recentSearches];
        return items.map((item) => item.id);
    }

    /** Works out what shows from the query and the server's answers so far. */
    private refresh(): void {
        const { client } = this.props;
        const query = this.snapshot.current.query;
        this.entries.clear();
        const keep = (entries: Entry[]): ChatListSearchItem[] =>
            entries.map((entry) => {
                this.entries.set(entry.item.id, entry);
                return entry.item;
            });

        if (!query) {
            const rooms = new Map(searchableRooms(client).map((room) => [room.roomId, room]));
            const recentChats = BreadcrumbsStore.instance.rooms
                .filter((room) => rooms.has(room.roomId))
                .slice(0, RECENT_CHATS)
                .map((room) => this.roomEntry(room, "recent", false));
            const recentSearches = SettingsStore.getValue(RECENT_SEARCHES, null).flatMap((roomId) => {
                const room = rooms.get(roomId);
                return room ? [this.roomEntry(room, "searched", true)] : [];
            });
            this.snapshot.merge({
                recentChats: keep(recentChats),
                recentSearches: keep(recentSearches),
                chats: [],
                global: [],
                globalMore: false,
                messages: [],
                activeId: undefined,
            });
            return;
        }

        const chats = this.matchingRooms(query).map((room) => this.roomEntry(room, "chat", true));
        const global = this.globalExpanded ? this.globalEntries : this.globalEntries.slice(0, GLOBAL_SHOWN);
        const shown = { chats: keep(chats), global: keep(global), messages: keep(this.messageEntries) };
        const ids = [...shown.chats, ...shown.global, ...shown.messages].map((item) => item.id);
        const activeId = this.snapshot.current.activeId;
        this.snapshot.merge({
            recentChats: [],
            recentSearches: [],
            ...shown,
            globalMore: !this.globalExpanded && this.globalEntries.length > GLOBAL_SHOWN,
            // The first result is the one Enter opens until the arrow keys pick another
            activeId: activeId && ids.includes(activeId) ? activeId : ids[0],
            messagesNotice: this.messagesNotice(),
        });
    }

    /** The user's chats whose name, address or, for a direct chat, the other person matches, the latest first. */
    private matchingRooms(query: string): Room[] {
        const { client } = this.props;
        const lower = query.toLowerCase();
        const normalized = normalize(query);
        const myUserId = client.getSafeUserId();
        return searchableRooms(client)
            .filter((room) => {
                if (room.normalizedName?.includes(normalized)) return true;
                if (room.getCanonicalAlias()?.toLowerCase().includes(lower)) return true;
                if (!DMRoomMap.shared().getUserIdForRoomId(room.roomId)) return false;
                return room
                    .getMembers()
                    .some(
                        (member) =>
                            member.userId !== myUserId &&
                            (member.name.toLowerCase().includes(lower) || member.userId.toLowerCase().includes(lower)),
                    );
            })
            .sort((a, b) => compareRoomsByRecency(a, b, myUserId));
    }

    private roomEntry(room: Room, prefix: string, remember: boolean): Entry {
        const otherUserId = DMRoomMap.shared().getUserIdForRoomId(room.roomId);
        return {
            item: {
                id: `${prefix}-${room.roomId}`,
                title: room.name,
                subtitle: otherUserId ?? _t("common|n_members", { count: room.getJoinedMemberCount() }),
            },
            avatar: { kind: "room", room },
            recentRoomId: remember ? room.roomId : undefined,
            open: () => this.viewRoom({ room_id: room.roomId, show_room_tile: true }),
        };
    }

    private viewRoom(payload: Omit<ViewRoomPayload, "action">): void {
        defaultDispatcher.dispatch<ViewRoomPayload>({ action: Action.ViewRoom, ...payload });
    }

    /** In a browser, the server can't search encrypted chats, so the messages say where they can be searched. */
    private messagesNotice(): string | undefined {
        if (EventIndexPeg.get()) return undefined;
        const { client } = this.props;
        const encrypted = searchableRooms(client).some((room) => room.hasEncryptionStateEvent());
        return encrypted ? _t("telement|chat_search|encrypted_notice") : undefined;
    }

    private async searchServer(query: string): Promise<void> {
        const generation = this.generation;
        const abort = new AbortController();
        this.abort = abort;
        this.snapshot.merge({ globalLoading: true, messagesLoading: true });
        await Promise.all([this.searchGlobal(query, generation), this.searchMessages(query, generation, abort)]);
    }

    /** People of the server's directory and its public rooms, but not those the user already has a chat with. */
    private async searchGlobal(query: string, generation: number): Promise<void> {
        const { client } = this.props;
        const joined = new Set(searchableRooms(client).map((room) => room.roomId));
        const [people, rooms] = await Promise.all([
            client
                .searchUserDirectory({ term: query, limit: SERVER_LIMIT })
                .then((answer) => answer.results)
                .catch((e) => {
                    logger.warn("Couldn't search the user directory", e);
                    return [];
                }),
            client
                .publicRooms({ limit: SERVER_LIMIT, filter: { generic_search_term: query } })
                .then((answer) => answer.chunk)
                .catch((e) => {
                    logger.warn("Couldn't search the public rooms", e);
                    return [];
                }),
        ]);
        if (generation !== this.generation) return;
        const myUserId = client.getUserId();
        // m.direct keeps the direct chats the user left, which the chats above don't show
        const hasChatWith = (userId: string): boolean =>
            DMRoomMap.shared()
                .getDMRoomsForUserId(userId)
                .some((roomId) => joined.has(roomId));
        const personEntries: Entry[] = people
            .filter((person) => person.user_id !== myUserId && !hasChatWith(person.user_id))
            .map((person) => {
                const name = person.display_name || person.user_id;
                return {
                    item: { id: `person-${person.user_id}`, title: name, subtitle: person.user_id },
                    avatar: { kind: "user", userId: person.user_id, name, avatarUrl: person.avatar_url },
                    open: () => void startDmOnFirstMessage(client, [new DirectoryMember(person)]),
                };
            });
        // The public rooms come from the user's server's directory, so that server can join them
        const directoryServer = client.getDomain();
        const roomEntries: Entry[] = rooms
            .filter((room) => !joined.has(room.room_id))
            .map((room) => {
                const name = room.name || room.canonical_alias || room.room_id;
                return {
                    item: {
                        id: `public-${room.room_id}`,
                        title: name,
                        subtitle: _t("common|n_members", { count: room.num_joined_members }),
                    },
                    avatar: { kind: "publicRoom", roomId: room.room_id, name, avatarUrl: room.avatar_url },
                    open: () =>
                        this.viewRoom({
                            room_id: room.room_id,
                            room_alias: room.canonical_alias,
                            should_peek: true,
                            via_servers: directoryServer ? [directoryServer] : undefined,
                        }),
                };
            });
        this.globalEntries = [...personEntries, ...roomEntries];
        this.snapshot.merge({ globalLoading: false });
        this.refresh();
    }

    private async searchMessages(query: string, generation: number, abort: AbortController): Promise<void> {
        try {
            const results = await eventSearch(this.props.client, query, undefined, abort.signal);
            if (generation !== this.generation) return;
            this.setMessages(results);
        } catch (e) {
            if (generation !== this.generation) return;
            logger.warn("Couldn't search the messages of all chats", e);
            this.snapshot.merge({ messagesLoading: false, messagesMore: false });
        }
    }

    /** Shows the messages found, newest first, each opening its chat at it and leaving the search open. */
    private setMessages(results: ISearchResults): void {
        const { client } = this.props;
        const showTwelveHour = SettingsStore.getValue("showTwelveHourTimestamps");
        const now = Date.now();
        this.messageResults = results;
        this.messageEntries = results.results.flatMap((result) => {
            const event = result.context.getEvent();
            const eventId = event.getId();
            const room = client.getRoom(event.getRoomId());
            // The server also finds rooms' names and topics, which Telegram's search leaves out
            if (!eventId || !room || !MESSAGE_TYPES.has(event.getType())) return [];
            const text = MessagePreviewStore.instance.generatePreviewForEvent(event);
            const sender = event.sender?.name ?? event.getSender() ?? "";
            return [
                {
                    item: {
                        id: `message-${eventId}`,
                        title: room.name,
                        subtitle: text ? `${sender}: ${text}` : sender,
                        date: formatChatListTimestamp(event.getTs(), now, showTwelveHour).label,
                    },
                    avatar: { kind: "room" as const, room },
                    keepsOpen: true,
                    open: () =>
                        this.viewRoom({
                            room_id: room.roomId,
                            event_id: eventId,
                            highlighted: true,
                            scroll_into_view: true,
                        }),
                },
            ];
        });
        this.snapshot.merge({ messagesLoading: false, messagesMore: !!results.next_batch });
        this.refresh();
    }
}
