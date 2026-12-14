/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "test-utils-rtl";
import { stubClient } from "test-utils";

import IconizedContextMenu, {
    IconizedContextMenuOption,
    IconizedContextMenuOptionList,
} from "../../components/views/context_menus/IconizedContextMenu";
import { type IReadReceiptProps } from "../../components/views/rooms/EventTile";
import dispatcher from "../../dispatcher/dispatcher";
import { Action } from "../../dispatcher/actions";
import { formatDate } from "../../DateUtils";
import { SeenByMenuItem } from "./SeenByMenuItem";

vi.mock("../../dispatcher/dispatcher");

const reader = (name: string, minute: number): IReadReceiptProps => ({
    userId: `@${name}:example.org`,
    roomMember: null,
    ts: new Date(2026, 10, 18, 19, minute).getTime(),
});
const bob = reader("bob", 34);
const carol = reader("carol", 30);
const readers = [bob, carol];

/** The item in a message menu, after another of the menu's items. */
function renderMenu(seenBy: IReadReceiptProps[], onFinished = vi.fn()): void {
    render(
        <IconizedContextMenu top={0} left={0} onFinished={onFinished}>
            <IconizedContextMenuOptionList>
                <SeenByMenuItem readers={seenBy} onFinished={onFinished} />
            </IconizedContextMenuOptionList>
            <IconizedContextMenuOptionList>
                <IconizedContextMenuOption label="Copy text" onClick={vi.fn()} />
            </IconizedContextMenuOptionList>
        </IconizedContextMenu>,
    );
}

const seenByItem = (): HTMLElement => screen.getByRole("menuitem", { name: "Seen by 2 people" });
const menus = (): HTMLElement[] => screen.getAllByRole("menu");

function openSubmenu(): HTMLElement {
    fireEvent.click(seenByItem());
    return menus().at(-1)!;
}

describe("SeenByMenuItem", () => {
    beforeEach(() => {
        stubClient();
    });

    afterEach(() => {
        vi.resetAllMocks();
    });

    it("shows the faces of the three latest readers only", () => {
        renderMenu([reader("dan", 40), reader("eve", 39), bob, carol]);
        const faces = screen.getByRole("menuitem", { name: "Seen by 4 people" }).querySelectorAll(".mx_BaseAvatar");

        expect(faces).toHaveLength(3);
    });

    it("opens a submenu of the readers, most recent first, each with when they read it", () => {
        renderMenu(readers);
        const submenu = openSubmenu();
        const rows = within(submenu).getAllByRole("menuitem");

        expect(menus()).toHaveLength(2);
        expect(seenByItem()).toHaveAttribute("aria-expanded", "true");
        expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual(["@bob:example.org", "@carol:example.org"]);
        expect(rows[0]).toHaveTextContent(formatDate(new Date(bob.ts)));
        expect(rows[0].querySelector(".mx_BaseAvatar")).not.toBeNull();
    });

    it("opens the submenu on hover and closes it when the pointer moves to another item", () => {
        renderMenu(readers);
        fireEvent.mouseEnter(seenByItem());

        expect(menus()).toHaveLength(2);

        fireEvent.pointerOver(screen.getByRole("menuitem", { name: "Copy text" }));

        expect(menus()).toHaveLength(1);
    });

    it("opens the submenu on the right arrow, which leaves the menu open", () => {
        const onFinished = vi.fn();
        renderMenu(readers, onFinished);
        fireEvent.keyDown(seenByItem(), { key: "ArrowRight" });

        expect(menus()).toHaveLength(2);
        expect(onFinished).not.toHaveBeenCalled();
    });

    it.each(["Escape", "ArrowLeft"])("closes only the submenu on %s", (key) => {
        const onFinished = vi.fn();
        renderMenu(readers, onFinished);
        const submenu = openSubmenu();
        fireEvent.keyDown(within(submenu).getAllByRole("menuitem")[0], { key });

        expect(menus()).toHaveLength(1);
        expect(onFinished).not.toHaveBeenCalled();
    });

    it("opens a reader's profile and closes the menu when they are chosen", () => {
        const onFinished = vi.fn();
        renderMenu(readers, onFinished);
        fireEvent.click(within(openSubmenu()).getByRole("menuitem", { name: "@carol:example.org" }));

        expect(dispatcher.dispatch).toHaveBeenCalledWith({
            action: Action.ViewUser,
            member: expect.objectContaining({ userId: "@carol:example.org" }),
            push: false,
        });
        expect(onFinished).toHaveBeenCalled();
    });
});
