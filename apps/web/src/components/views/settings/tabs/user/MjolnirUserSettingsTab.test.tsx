/*
Copyright 2024 New Vector Ltd.
Copyright 2023 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, within } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import { type Room } from "matrix-js-sdk/src/matrix";
import { getMockClientWithEventEmitter, mockClientMethodsUser } from "test-utils";

import MjolnirUserSettingsTab from "./MjolnirUserSettingsTab";
import MatrixClientContext from "../../../../../contexts/MatrixClientContext";
import SettingsStore from "../../../../../settings/SettingsStore";
import { Mjolnir } from "../../../../../mjolnir/Mjolnir";
import { type BanList, RULE_USER } from "../../../../../mjolnir/BanList";
import { type ListRule } from "../../../../../mjolnir/ListRule";
import { hasModuleClass } from "../../../../../test/telement/moduleClass";

describe("<MjolnirUserSettingsTab />", () => {
    const userId = "@alice:server.org";
    const mockClient = getMockClientWithEventEmitter({
        ...mockClientMethodsUser(userId),
        getRoom: vi.fn(),
        leave: vi.fn().mockResolvedValue({}),
    });

    const getComponent = () =>
        render(<MjolnirUserSettingsTab />, {
            wrapper: ({ children }) => (
                <MatrixClientContext.Provider value={mockClient}>{children}</MatrixClientContext.Provider>
            ),
        });

    it("renders correctly when user has no ignored users", () => {
        vi.spyOn(SettingsStore, "getValue").mockReturnValue(null);
        const { container } = getComponent();

        expect(container).toMatchSnapshot();
    });

    describe("with rules and ban lists", () => {
        const rule = { entity: "@spam:example.org", kind: RULE_USER } as ListRule;
        const personalList = {
            roomId: "!personal:server.org",
            userRules: [rule],
            serverRules: [],
            unbanEntity: vi.fn().mockResolvedValue({}),
        } as unknown as BanList;
        const sharedList = { roomId: "!shared:server.org", userRules: [], serverRules: [] } as unknown as BanList;
        const unsubscribeFromList = vi.fn().mockResolvedValue(undefined);

        /** Renders the tab with the lists, the shared one's room `room` as the client knows it. */
        function renderWithLists(room: Room | null = null): void {
            vi.spyOn(Mjolnir, "sharedInstance").mockReturnValue({
                getPersonalList: () => personalList,
                lists: [personalList, sharedList],
                unsubscribeFromList,
            } as unknown as Mjolnir);
            mockClient.getRoom.mockReturnValue(room);
            getComponent();
        }

        afterEach(() => {
            vi.mocked(Mjolnir.sharedInstance).mockRestore();
        });

        /** The list's rows, each what it names and the labels of its buttons at its end. */
        const rows = (list: HTMLElement): [string, string[]][] =>
            within(list)
                .getAllByRole("listitem")
                .map((row) => [
                    row.firstElementChild!.textContent!,
                    within(row.lastElementChild as HTMLElement)
                        .getAllByRole("button")
                        .map((button) => button.textContent!),
                ]);

        it("lists the rules as rows, what each names with Remove as red text at its end", async () => {
            renderWithLists();
            const list = screen.getByText("@spam:example.org").closest("ul")!;

            expect(list).toHaveClass("mx_MjolnirUserSettingsTab_list");
            expect(rows(list)).toEqual([["@spam:example.org", ["Remove"]]]);
            const remove = within(list).getByRole("button", { name: "Remove" });
            expect(hasModuleClass(remove, "destructive")).toBe(true);
            expect(remove).toHaveAccessibleDescription("@spam:example.org");

            await userEvent.click(remove);
            expect(personalList.unbanEntity).toHaveBeenCalledWith(RULE_USER, "@spam:example.org");
        });

        it("lists the ban lists as rows, each one's name with View rules and a red Unsubscribe at its end", async () => {
            renderWithLists({ name: "Spam list" } as Room);
            const list = screen.getByText("!shared:server.org").closest("ul")!;

            expect(list).toHaveClass("mx_MjolnirUserSettingsTab_list");
            expect(rows(list)).toEqual([["Spam list (!shared:server.org)", ["View rules", "Unsubscribe"]]]);
            const [viewRules, unsubscribe] = within(list).getAllByRole("button");
            expect(hasModuleClass(viewRules, "button")).toBe(true);
            expect(viewRules.className).not.toMatch(/(^|\s)_destructive_/);
            expect(hasModuleClass(unsubscribe, "destructive")).toBe(true);
            expect(unsubscribe).toHaveAccessibleDescription(/^Spam list \(.*!shared:server\.org.*\)$/);

            await userEvent.click(unsubscribe);
            expect(unsubscribeFromList).toHaveBeenCalledWith("!shared:server.org");
            expect(mockClient.leave).toHaveBeenCalledWith("!shared:server.org");
        });

        it("names a list whose room the client doesn't know by its room ID", () => {
            renderWithLists(null);

            expect(screen.getByText("!shared:server.org", { selector: "code" })).toBeInTheDocument();
            expect(screen.queryByText("list.roomId")).toBeNull();
        });
    });
});
