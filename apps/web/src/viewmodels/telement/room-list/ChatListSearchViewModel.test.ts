/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    type ISearchResults,
    KnownMembership,
    type MatrixClient,
    MatrixEvent,
    Room,
    type SearchResult,
} from "matrix-js-sdk/src/matrix";
import { normalize } from "matrix-js-sdk/src/utils";
import { stubClient, tearDownAfterTest } from "test-utils";

import { ChatListSearchViewModel, GLOBAL_SHOWN, SERVER_SEARCH_DELAY_MS } from "./ChatListSearchViewModel";
import defaultDispatcher from "../../../dispatcher/dispatcher";
import { Action } from "../../../dispatcher/actions";
import DMRoomMap from "../../../utils/DMRoomMap";
import SettingsStore from "../../../settings/SettingsStore";
import { BreadcrumbsStore } from "../../../stores/BreadcrumbsStore";
import EventIndexPeg from "../../../indexing/EventIndexPeg";
import eventSearch, { searchPagination } from "../../../Searching";
import { startDmOnFirstMessage } from "../../../utils/direct-messages";

vi.mock("../../../Searching", () => ({ default: vi.fn(), searchPagination: vi.fn() }));
vi.mock("../../../utils/direct-messages", async (original) => ({
    ...(await original<typeof import("../../../utils/direct-messages")>()),
    startDmOnFirstMessage: vi.fn(),
}));

describe("ChatListSearchViewModel", () => {
    let client: MatrixClient;
    let rooms: Room[];
    let recentSearches: string[];
    let vm: ChatListSearchViewModel;

    function room(roomId: string, name: string, options: { dmWith?: string; encrypted?: boolean } = {}): Room {
        const r = new Room(roomId, client, client.getSafeUserId());
        r.name = name;
        r.normalizedName = normalize(name);
        vi.spyOn(r, "getMyMembership").mockReturnValue(KnownMembership.Join);
        vi.spyOn(r, "getJoinedMemberCount").mockReturnValue(3);
        vi.spyOn(r, "hasEncryptionStateEvent").mockReturnValue(!!options.encrypted);
        if (options.dmWith) {
            vi.spyOn(r, "getMembers").mockReturnValue([
                { userId: options.dmWith, name: "Clara Oswald" } as never,
                { userId: client.getSafeUserId(), name: "Me" } as never,
            ]);
        }
        return r;
    }

    function message(r: Room, eventId: string, body: string, ts: number, type = "m.room.message"): SearchResult {
        const event = new MatrixEvent({
            type,
            event_id: eventId,
            room_id: r.roomId,
            sender: "@anna:example.org",
            origin_server_ts: ts,
            content: { msgtype: "m.text", body },
        });
        return { context: { getEvent: () => event } } as unknown as SearchResult;
    }

    const ids = (key: "recentChats" | "recentSearches" | "chats" | "global" | "messages"): string[] =>
        vm.getSnapshot()[key].map((item) => item.id);

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        client = stubClient();
        rooms = [
            room("!trip:example.org", "Holiday trip"),
            room("!design:example.org", "Design team"),
            room("!dm:example.org", "Clara", { dmWith: "@clara:example.org" }),
        ];
        vi.mocked(client.getVisibleRooms).mockReturnValue(rooms);
        vi.mocked(client.getRoom).mockImplementation((id) => rooms.find((r) => r.roomId === id) ?? null);
        // Holly's direct chat is one the user left, which m.direct still lists
        const dmRooms: Record<string, string[]> = {
            "@clara:example.org": ["!dm:example.org"],
            "@holly:example.org": ["!left:example.org"],
        };
        DMRoomMap.setShared({
            getUserIdForRoomId: (id: string) => (id === "!dm:example.org" ? "@clara:example.org" : undefined),
            getDMRoomsForUserId: (userId: string) => dmRooms[userId] ?? [],
        } as unknown as DMRoomMap);
        recentSearches = ["!design:example.org"];
        vi.spyOn(SettingsStore, "getValue").mockImplementation(((name: string) =>
            name === "SpotlightSearch.recentSearches" ? recentSearches : false) as typeof SettingsStore.getValue);
        vi.spyOn(SettingsStore, "setValue").mockImplementation(async (_name, _room, _level, value) => {
            recentSearches = value as string[];
        });
        vi.spyOn(BreadcrumbsStore.instance, "rooms", "get").mockReturnValue([rooms[2], rooms[0]]);
        vi.spyOn(EventIndexPeg, "get").mockReturnValue(null);
        vi.mocked(client.searchUserDirectory).mockResolvedValue({ limited: false, results: [] });
        client.publicRooms = vi.fn().mockResolvedValue({ chunk: [] });
        vi.mocked(eventSearch).mockResolvedValue({ results: [], highlights: [], count: 0 } as ISearchResults);
        vi.spyOn(defaultDispatcher, "dispatch");
        vm = new ChatListSearchViewModel({ client });
        tearDownAfterTest(vm);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it("opens on the chats opened last and the recent searches, and closes again when left empty", () => {
        vm.openResults();
        expect(vm.getSnapshot().open).toBe(true);
        expect(ids("recentChats")).toEqual(["recent-!dm:example.org", "recent-!trip:example.org"]);
        expect(ids("recentSearches")).toEqual(["searched-!design:example.org"]);

        vm.clearRecentSearches();
        expect(ids("recentSearches")).toEqual([]);
        vm.onBlur();
        expect(vm.getSnapshot().open).toBe(false);
    });

    it("finds the user's chats by name and a direct chat by the other person at once, the first ready for Enter", () => {
        vm.setQuery("holi");
        expect(ids("chats")).toEqual(["chat-!trip:example.org"]);
        expect(vm.getSnapshot().activeId).toBe("chat-!trip:example.org");

        vm.setQuery("oswald ");
        expect(vm.getSnapshot()).toMatchObject({ text: "oswald ", query: "oswald" });
        expect(vm.getSnapshot().chats).toEqual([
            { id: "chat-!dm:example.org", title: "Clara", subtitle: "@clara:example.org" },
        ]);
        expect(client.searchUserDirectory).not.toHaveBeenCalled();
    });

    it("shows the server's results loading from the first key, asks once typing stops, and leaves out the people and rooms the user already has", async () => {
        vi.mocked(client.searchUserDirectory).mockResolvedValue({
            limited: false,
            results: [
                { user_id: "@clara:example.org", display_name: "Clara" },
                ...Array.from({ length: GLOBAL_SHOWN + 1 }, (_, n) => ({ user_id: `@h${n}:example.org` })),
            ],
        });
        vi.mocked(client.publicRooms).mockResolvedValue({
            chunk: [
                { room_id: "!trip:example.org", num_joined_members: 4, name: "Holiday trip" },
                { room_id: "!spain:example.org", num_joined_members: 1204, name: "Holidays in Spain" },
            ],
        } as never);
        vm.setQuery("h");
        vm.setQuery("ho");
        expect(vm.getSnapshot()).toMatchObject({ globalLoading: true, messagesLoading: true });
        expect(client.searchUserDirectory).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(SERVER_SEARCH_DELAY_MS);

        expect(client.searchUserDirectory).toHaveBeenCalledExactlyOnceWith({ term: "ho", limit: 20 });
        expect(ids("global")).toHaveLength(GLOBAL_SHOWN);
        expect(vm.getSnapshot().globalMore).toBe(true);
        vm.showMoreGlobal();
        expect(ids("global")).toEqual([
            ...Array.from({ length: GLOBAL_SHOWN + 1 }, (_, n) => `person-@h${n}:example.org`),
            "public-!spain:example.org",
        ]);
        expect(vm.getSnapshot().global.at(-1)).toMatchObject({ title: "Holidays in Spain", subtitle: "1204 members" });

        // Joined through the user's server, whose directory found the room
        vm.select("public-!spain:example.org");
        expect(defaultDispatcher.dispatch).toHaveBeenCalledWith({
            action: Action.ViewRoom,
            room_id: "!spain:example.org",
            should_peek: true,
            via_servers: ["matrix.org"],
        });
    });

    it("shows the messages of all chats newest first, loads older ones, and opens one at it, staying open", async () => {
        const first = {
            results: [
                message(rooms[0], "$new", "holiday photos", 2000),
                message(rooms[0], "$name", "Holiday trip", 1500, "m.room.name"),
            ],
            highlights: [],
            count: 2,
            next_batch: "more",
        } as unknown as ISearchResults;
        vi.mocked(eventSearch).mockResolvedValue(first);
        vi.mocked(searchPagination).mockResolvedValue({
            ...first,
            results: [...first.results, message(rooms[1], "$old", "after the holiday", 1000)],
            next_batch: undefined,
        } as ISearchResults);

        vm.setQuery("holiday");
        await vi.advanceTimersByTimeAsync(SERVER_SEARCH_DELAY_MS);
        expect(eventSearch).toHaveBeenCalledWith(client, "holiday", undefined, expect.any(AbortSignal));
        expect(vm.getSnapshot().messages[0]).toMatchObject({
            id: "message-$new",
            title: "Holiday trip",
            subtitle: "@anna:example.org: holiday photos",
        });
        expect(vm.getSnapshot().messagesMore).toBe(true);

        vm.loadMoreMessages();
        await vi.advanceTimersByTimeAsync(0);
        expect(ids("messages")).toEqual(["message-$new", "message-$old"]);
        expect(vm.getSnapshot().messagesMore).toBe(false);

        vm.select("message-$old");
        expect(defaultDispatcher.dispatch).toHaveBeenCalledWith({
            action: Action.ViewRoom,
            room_id: "!design:example.org",
            event_id: "$old",
            highlighted: true,
            scroll_into_view: true,
        });
        expect(vm.getSnapshot()).toMatchObject({ open: true, query: "holiday" });
    });

    it("drops an answer to an earlier query", async () => {
        let answer!: (results: ISearchResults) => void;
        vi.mocked(eventSearch).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
        vm.setQuery("holiday");
        await vi.advanceTimersByTimeAsync(SERVER_SEARCH_DELAY_MS);
        vm.setQuery("design");
        answer({ results: [message(rooms[0], "$late", "holiday", 1)], highlights: [], count: 1 } as never);
        await vi.advanceTimersByTimeAsync(0);
        expect(ids("messages")).toEqual([]);
    });

    it("says in a browser that encrypted chats' messages are searched only in the desktop app", () => {
        rooms.push(room("!secret:example.org", "Secrets", { encrypted: true }));
        vm.setQuery("x");
        expect(vm.getSnapshot().messagesNotice).toBe(
            "Messages of encrypted chats can be searched only in Telement Desktop.",
        );
        vm.close();
        expect(vm.getSnapshot().messagesNotice).toBeUndefined();

        vi.mocked(EventIndexPeg.get).mockReturnValue({} as never);
        vm.setQuery("y");
        expect(vm.getSnapshot().messagesNotice).toBeUndefined();
    });

    it("opens a chat, remembering it first among the recent searches as the search dialog does, and closes", () => {
        vm.setQuery("trip");
        vm.select("chat-!trip:example.org");
        expect(defaultDispatcher.dispatch).toHaveBeenCalledWith({
            action: Action.ViewRoom,
            room_id: "!trip:example.org",
            show_room_tile: true,
        });
        expect(recentSearches).toEqual(["!trip:example.org", "!design:example.org"]);
        expect(vm.getSnapshot()).toMatchObject({ open: false, query: "" });
        expect(vm.getSnapshot().activeId).toBeUndefined();
        expect(vm.onKey("Enter")).toBe(false);

        vm.openResults();
        expect(ids("recentSearches")).toEqual(["searched-!trip:example.org", "searched-!design:example.org"]);
    });

    it("keeps the ten newest recent searches", () => {
        recentSearches = Array.from({ length: 10 }, (_, n) => `!old${n}:example.org`);
        vm.setQuery("trip");
        vm.select("chat-!trip:example.org");
        expect(recentSearches).toHaveLength(10);
        expect(recentSearches[0]).toBe("!trip:example.org");
        expect(recentSearches.at(-1)).toBe("!old8:example.org");
    });

    it("starts a direct chat with a person of the directory, also one whose direct chat the user left", async () => {
        vi.mocked(client.searchUserDirectory).mockResolvedValue({
            limited: false,
            results: [{ user_id: "@holly:example.org", display_name: "Holly" }],
        });
        vm.setQuery("holly");
        await vi.advanceTimersByTimeAsync(SERVER_SEARCH_DELAY_MS);
        expect(ids("global")).toEqual(["person-@holly:example.org"]);
        vm.select("person-@holly:example.org");
        expect(vi.mocked(startDmOnFirstMessage).mock.calls[0][1][0].userId).toBe("@holly:example.org");
    });

    it("moves through the results with the arrow keys, opens one with Enter, and clears, then closes, with Escape", () => {
        vm.setQuery("a");
        expect(ids("chats")).toEqual(["chat-!trip:example.org", "chat-!design:example.org", "chat-!dm:example.org"]);
        expect(vm.onKey("ArrowDown")).toBe(true);
        expect(vm.getSnapshot().activeId).toBe("chat-!design:example.org");
        vm.onKey("ArrowUp");
        vm.onKey("ArrowUp");
        expect(vm.getSnapshot().activeId).toBe("chat-!trip:example.org");
        expect(vm.onKey("Tab")).toBe(false);

        expect(vm.onKey("Escape")).toBe(true);
        expect(vm.getSnapshot()).toMatchObject({
            open: true,
            query: "",
            text: "",
            globalLoading: false,
            messagesLoading: false,
        });
        expect(vm.onKey("Escape")).toBe(true);
        expect(vm.getSnapshot().open).toBe(false);
        expect(vm.onKey("Escape")).toBe(false);

        vm.setQuery("design");
        expect(vm.onKey("Enter")).toBe(true);
        expect(defaultDispatcher.dispatch).toHaveBeenCalledWith({
            action: Action.ViewRoom,
            room_id: "!design:example.org",
            show_room_tile: true,
        });
    });

    it("asks for the field's focus when ⇧⌘F asks for the search, starting with a character typed on the list", () => {
        defaultDispatcher.dispatch({ action: Action.FocusChatListSearch }, true);
        expect(vm.getSnapshot()).toMatchObject({ focusRequest: 1, open: true, query: "" });
        defaultDispatcher.dispatch({ action: Action.FocusChatListSearch, initialText: "d" }, true);
        expect(vm.getSnapshot()).toMatchObject({ focusRequest: 2, text: "d" });
        expect(vm.getSnapshot().chats.map((chat) => chat.title)).toContain("Design team");
    });
});
