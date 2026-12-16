/*
Copyright 2024 New Vector Ltd.
Copyright 2023 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { render, screen } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import { getMockClientWithEventEmitter, mockClientMethodsRooms, mockClientMethodsUser } from "test-utils";
import { Room } from "matrix-js-sdk/src/matrix";
import { vi, describe, it, expect } from "vitest";

import ManageRestrictedJoinRuleDialog from "./ManageRestrictedJoinRuleDialog";
import DMRoomMap from "../../../utils/DMRoomMap";
import { SDKContextClass } from "../../../contexts/SDKContextClass.ts";
import { hasModuleClass } from "../../../test/telement/moduleClass";

describe("<ManageRestrictedJoinRuleDialog />", () => {
    const userId = "@alice:server.org";
    const mockClient = getMockClientWithEventEmitter({
        ...mockClientMethodsUser(userId),
        ...mockClientMethodsRooms([]),
    });
    const room = new Room("!roomId:server", mockClient, userId);
    mockClient.getRoom.mockReturnValue(room);
    DMRoomMap.makeShared(mockClient);

    const onFinished = vi.fn();
    const getComponent = (props = {}) =>
        render(<ManageRestrictedJoinRuleDialog room={room} onFinished={onFinished} {...props} />);

    it("should render empty state", () => {
        expect(getComponent().asFragment()).toMatchSnapshot();
    });

    it("should list spaces which are not parents of the room", () => {
        const space1 = new Room("!space:server", mockClient, userId);
        space1.name = "Other Space";
        vi.spyOn(SDKContextClass.instance.spaceStore, "spacePanelSpaces", "get").mockReturnValue([space1]);

        expect(getComponent().asFragment()).toMatchSnapshot();
    });

    it("ends in the dialogs' shared footer, Cancel before Confirm", async () => {
        getComponent();
        const cancel = screen.getByRole("button", { name: "Cancel" });
        const confirm = screen.getByRole("button", { name: "Confirm" });

        expect(hasModuleClass(confirm.parentElement!, "footer")).toBe(true);
        expect([...confirm.parentElement!.children]).toEqual([cancel, confirm]);
        expect(hasModuleClass(cancel, "button") && hasModuleClass(confirm, "button")).toBe(true);

        await userEvent.click(confirm);
        expect(onFinished).toHaveBeenCalledWith([]);
    });
});
