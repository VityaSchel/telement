/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, render, screen, waitFor } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import { EventType, type MatrixClient, Room } from "matrix-js-sdk/src/matrix";
import { createTestClient, mkEvent, withClientContextRenderOptions } from "test-utils";

import SpaceSettingsGeneralTab from "./SpaceSettingsGeneralTab";
import SpaceSettingsDialog from "../dialogs/SpaceSettingsDialog";
import { MatrixClientPeg } from "../../../MatrixClientPeg";

const AVATAR_FILE = new File([Uint8Array.from(atob("R0lGODlhAQABAAAAACw="), (c) => c.charCodeAt(0))], "avatar.gif", {
    type: "image/gif",
});

describe("<SpaceSettingsGeneralTab />", () => {
    let client: MatrixClient;
    let space: Room;

    // As sync applies a state event to the space
    const receive = (type: EventType, content: object): void => {
        act(() => {
            space.currentState.setStateEvents([
                mkEvent({ type, room: space.roomId, user: client.getSafeUserId(), skey: "", event: true, content }),
            ]);
            space.recalculate();
        });
    };

    beforeEach(() => {
        client = createTestClient();
        vi.mocked(client.isVersionSupported).mockResolvedValue(true);
        vi.mocked(client.uploadContent).mockResolvedValue({ content_uri: "mxc://server/new" });
        MatrixClientPeg.get = vi.fn().mockReturnValue(client);
        MatrixClientPeg.safeGet = vi.fn().mockReturnValue(client);
        space = new Room("!studio:server", client, client.getSafeUserId());
        receive(EventType.RoomName, { name: "Studio" });
    });

    const renderTab = (): void => {
        render(<SpaceSettingsGeneralTab matrixClient={client} space={space} />, withClientContextRenderOptions(client));
    };

    const getCancel = (): HTMLElement => screen.getByRole("button", { name: "Cancel" });
    const getSave = (): HTMLElement => screen.getByRole("button", { name: /^(Save changes|Saving…)$/i });

    it("leaves focus to the dialog, so space settings open on the General tab as the other settings do", async () => {
        render(
            <SpaceSettingsDialog matrixClient={client} space={space} onFinished={vi.fn()} />,
            withClientContextRenderOptions(client),
        );

        await waitFor(() => expect(screen.getByRole("tab", { name: "General" })).toHaveFocus());
    });

    it("turns Cancel and Save off once a new avatar is saved, and shows it once it arrives by sync", async () => {
        const user = userEvent.setup();
        const sent = Promise.withResolvers<{ event_id: string }>();
        vi.mocked(client.sendStateEvent).mockReturnValue(sent.promise);
        renderTab();

        await user.upload(screen.getByAltText("Upload"), AVATAR_FILE);
        await user.click(getSave());
        await waitFor(() =>
            expect(client.sendStateEvent).toHaveBeenCalledWith(
                space.roomId,
                EventType.RoomAvatar,
                { url: "mxc://server/new" },
                "",
            ),
        );
        expect(getSave()).toHaveTextContent("Saving…");

        sent.resolve({ event_id: "$avatar" });
        await waitFor(() => expect(getSave()).toHaveTextContent(/^Save changes$/i));
        expect(getSave()).toHaveAttribute("aria-disabled", "true");
        expect(getCancel()).toHaveAttribute("aria-disabled", "true");

        receive(EventType.RoomAvatar, { url: "mxc://server/new" });
        expect(screen.getByRole("group", { name: "Avatar" }).querySelector("img")).toHaveAttribute(
            "src",
            expect.stringContaining("server/new"),
        );
    });

    it.each([
        { field: "Name", typed: " 2", type: EventType.RoomName, content: { name: "Studio 2" } },
        { field: "Description", typed: "Our studio", type: EventType.RoomTopic, content: { topic: "Our studio" } },
    ])("turns Cancel and Save off once the saved $field arrives by sync", async ({ field, typed, type, content }) => {
        const user = userEvent.setup();
        renderTab();

        await user.type(screen.getByRole("textbox", { name: field }), typed);
        await user.click(getSave());
        await waitFor(() => expect(getSave()).toHaveTextContent(/^Save changes$/i));
        expect(getSave()).not.toHaveAttribute("aria-disabled", "true");

        receive(type, content);
        expect(getSave()).toHaveAttribute("aria-disabled", "true");
        expect(getCancel()).toHaveAttribute("aria-disabled", "true");
    });
});
