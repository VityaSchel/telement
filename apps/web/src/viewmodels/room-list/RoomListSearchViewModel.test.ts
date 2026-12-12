/*
 * Copyright 2025 New Vector Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

// @vitest-environment happy-dom

import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import { stubClient, TestSDKContext, tearDownAfterTest } from "test-utils";

import { RoomListSearchViewModel } from "./RoomListSearchViewModel";
import { ChatListSearchViewModel } from "./ChatListSearchViewModel";
import { MetaSpace } from "../../stores/spaces";
import { shouldShowComponent } from "../../customisations/helpers/UIComponents";
import defaultDispatcher from "../../dispatcher/dispatcher";
import { Action } from "../../dispatcher/actions";
import LegacyCallHandler, { LegacyCallHandlerEvent } from "../../LegacyCallHandler";

vi.mock("../../customisations/helpers/UIComponents", () => ({
    shouldShowComponent: vi.fn(),
}));

const platform = vi.hoisted(() => ({ isMac: false }));
vi.mock("../../Keyboard", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../Keyboard")>()),
    get IS_MAC() {
        return platform.isMac;
    },
}));

describe("RoomListSearchViewModel", () => {
    const context = new TestSDKContext();

    let search: ChatListSearchViewModel;

    beforeEach(() => {
        search = new ChatListSearchViewModel({ client: stubClient() });
        tearDownAfterTest(search);
        vi.mocked(shouldShowComponent).mockReturnValue(true);
        context._LegacyCallHandler = new LegacyCallHandler(context);
        vi.spyOn(context._LegacyCallHandler, "getSupportsPstnProtocol").mockReturnValue(false);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        platform.isMac = false;
    });

    describe("snapshot", () => {
        it("should show explore button in Home space when UIComponent.ExploreRooms is enabled", () => {
            vi.mocked(shouldShowComponent).mockReturnValue(true);
            const vm = new RoomListSearchViewModel({
                activeSpace: MetaSpace.Home,
                legacyCallHandler: context.legacyCallHandler,
                search,
            });
            tearDownAfterTest(vm);

            expect(vm.getSnapshot().displayExploreButton).toBe(true);
        });

        it("should hide explore button when not in Home space", () => {
            vi.mocked(shouldShowComponent).mockReturnValue(true);
            const vm = new RoomListSearchViewModel({
                activeSpace: MetaSpace.VideoRooms,
                legacyCallHandler: context.legacyCallHandler,
                search,
            });
            tearDownAfterTest(vm);

            expect(vm.getSnapshot().displayExploreButton).toBe(false);
        });

        it("should hide explore button when UIComponent.ExploreRooms is disabled", () => {
            vi.mocked(shouldShowComponent).mockReturnValue(false);
            const vm = new RoomListSearchViewModel({
                activeSpace: MetaSpace.Home,
                legacyCallHandler: context.legacyCallHandler,
                search,
            });
            tearDownAfterTest(vm);

            expect(vm.getSnapshot().displayExploreButton).toBe(false);
        });

        it("should show dial button when PSTN protocol is supported", () => {
            vi.spyOn(context.legacyCallHandler, "getSupportsPstnProtocol").mockReturnValue(true);
            const vm = new RoomListSearchViewModel({
                activeSpace: MetaSpace.Home,
                legacyCallHandler: context.legacyCallHandler,
                search,
            });
            tearDownAfterTest(vm);

            expect(vm.getSnapshot().displayDialButton).toBe(true);
        });

        it("should hide dial button when PSTN protocol is not supported", () => {
            vi.spyOn(context.legacyCallHandler, "getSupportsPstnProtocol").mockReturnValue(false);
            const vm = new RoomListSearchViewModel({
                activeSpace: MetaSpace.Home,
                legacyCallHandler: context.legacyCallHandler,
                search,
            });
            tearDownAfterTest(vm);

            expect(vm.getSnapshot().displayDialButton).toBe(false);
        });

        it.each([
            { isMac: true, searchShortcut: "⇧⌘F" },
            { isMac: false, searchShortcut: "Ctrl+Shift+F" },
        ])("should write the search shortcut as $searchShortcut when isMac is $isMac", ({ isMac, searchShortcut }) => {
            platform.isMac = isMac;
            const vm = new RoomListSearchViewModel({
                activeSpace: MetaSpace.Home,
                legacyCallHandler: context.legacyCallHandler,
                search,
            });
            tearDownAfterTest(vm);

            expect(vm.getSnapshot().searchShortcut).toBe(searchShortcut);
        });
    });

    describe("actions", () => {
        it("hands the field's text, focus and keys to the search, and shows what the search holds", () => {
            const vm = new RoomListSearchViewModel({
                activeSpace: MetaSpace.Home,
                legacyCallHandler: context.legacyCallHandler,
                search,
            });
            tearDownAfterTest(vm);

            vm.onSearchOpen();
            expect(vm.getSnapshot()).toMatchObject({ searchOpen: true, query: "" });
            vm.onQueryChange("holiday ");
            expect(vm.getSnapshot()).toMatchObject({ query: "holiday ", searchOpen: true });
            expect(search.getSnapshot().query).toBe("holiday");
            expect(vm.onSearchKey("Escape")).toBe(true);
            expect(vm.getSnapshot().query).toBe("");
            vm.onSearchBlur();
            expect(vm.getSnapshot().searchOpen).toBe(false);
        });

        it("follows another search it is given, as when the panel is remounted", () => {
            const vm = new RoomListSearchViewModel({
                activeSpace: MetaSpace.Home,
                legacyCallHandler: context.legacyCallHandler,
                search,
            });
            tearDownAfterTest(vm);
            const other = new ChatListSearchViewModel({ client: stubClient() });
            tearDownAfterTest(other);

            vm.setSearch(other);
            vm.onQueryChange("garden");
            expect(other.getSnapshot().query).toBe("garden");
            expect(search.getSnapshot().query).toBe("");
            search.setQuery("ignored");
            expect(vm.getSnapshot().query).toBe("garden");
        });

        it("asks for the field's focus when something asks for the search, as ⇧⌘F does", () => {
            const vm = new RoomListSearchViewModel({
                activeSpace: MetaSpace.Home,
                legacyCallHandler: context.legacyCallHandler,
                search,
            });
            tearDownAfterTest(vm);

            defaultDispatcher.dispatch({ action: Action.FocusChatListSearch }, true);

            expect(vm.getSnapshot()).toMatchObject({ focusRequest: 1, searchOpen: true });
        });

        it("should fire OpenDialPad action when onDialPadClick is called", () => {
            const fireSpy = vi.spyOn(defaultDispatcher, "fire");
            const vm = new RoomListSearchViewModel({
                activeSpace: MetaSpace.Home,
                legacyCallHandler: context.legacyCallHandler,
                search,
            });
            tearDownAfterTest(vm);

            vm.onDialPadClick();
            expect(fireSpy).toHaveBeenCalledWith(Action.OpenDialPad);
        });

        it("should fire ViewRoomDirectory action and track interaction when onExploreClick is called", () => {
            const fireSpy = vi.spyOn(defaultDispatcher, "fire");
            const vm = new RoomListSearchViewModel({
                activeSpace: MetaSpace.Home,
                legacyCallHandler: context.legacyCallHandler,
                search,
            });
            tearDownAfterTest(vm);

            const mockEvent = {} as React.MouseEvent<HTMLButtonElement>;
            vm.onExploreClick(mockEvent);

            expect(fireSpy).toHaveBeenCalledWith(Action.ViewRoomDirectory);
        });
    });

    it("should update snapshot when PSTN protocol support changes", () => {
        vi.spyOn(context.legacyCallHandler, "getSupportsPstnProtocol").mockReturnValue(false);
        const vm = new RoomListSearchViewModel({
            activeSpace: MetaSpace.Home,
            legacyCallHandler: context.legacyCallHandler,
            search,
        });
        tearDownAfterTest(vm);

        expect(vm.getSnapshot().displayDialButton).toBe(false);

        // Simulate PSTN protocol support change
        vi.spyOn(context.legacyCallHandler, "getSupportsPstnProtocol").mockReturnValue(true);
        context.legacyCallHandler.emit(LegacyCallHandlerEvent.ProtocolSupport);

        expect(vm.getSnapshot().displayDialButton).toBe(true);

        vm.dispose();
    });
});
