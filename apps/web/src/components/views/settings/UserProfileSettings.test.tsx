/*
Copyright 2024 New Vector Ltd.
Copyright 2024 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, render, screen, within } from "test-utils-rtl";
import { mkStubRoom, stubClient } from "test-utils";
import { type MatrixClient, type UploadResponse } from "matrix-js-sdk/src/matrix";
import userEvent from "@testing-library/user-event";
import { TooltipProvider } from "@vector-im/compound-web";
import { ToastContext, type ToastRack } from "@element-hq/web-shared-components";

import UserProfileSettings from "./UserProfileSettings";
import { OwnProfileStore } from "../../../stores/OwnProfileStore";
import MatrixClientContext from "../../../contexts/MatrixClientContext";
import Modal from "../../../Modal";
import SettingsStore from "../../../settings/SettingsStore";
import { revealSetting } from "../../../telement/settings/revealSetting";

interface MockedAvatarSettingProps {
    removeAvatar: () => void;
    onChange: (file: File) => void;
}

let removeAvatarFn: () => void;
let changeAvatarFn: (file: File) => void;

vi.mock("./AvatarSetting", () => ({
    default: (({ removeAvatar, onChange }) => {
        removeAvatarFn = removeAvatar;
        changeAvatarFn = onChange;
        return <div>Mocked AvatarSetting</div>;
    }) as React.FC<MockedAvatarSettingProps>,
}));

vi.mock("../../../dispatcher/dispatcher", () => ({
    default: {
        dispatch: vi.fn(),
        register: vi.fn(),
    },
}));

const renderProfileSettings = (
    toastRack: Partial<ToastRack>,
    client: MatrixClient,
    { startCustomStatus, canSetDisplayName = true }: { startCustomStatus?: boolean; canSetDisplayName?: boolean } = {},
) => {
    return render(
        <TooltipProvider>
            <MatrixClientContext.Provider value={client}>
                <ToastContext.Provider value={toastRack as ToastRack}>
                    <UserProfileSettings
                        canSetAvatar={true}
                        canSetDisplayName={canSetDisplayName}
                        startCustomStatus={startCustomStatus}
                    />
                </ToastContext.Provider>
            </MatrixClientContext.Provider>
        </TooltipProvider>,
    );
};

describe("ProfileSettings", () => {
    let client: MatrixClient;
    let toastRack: Partial<ToastRack>;

    beforeEach(() => {
        client = stubClient();
        toastRack = {
            displayToast: vi.fn().mockReturnValue(vi.fn()),
        };
    });

    it("shows the custom status editor when startCustomStatus is set", async () => {
        vi.spyOn(SettingsStore, "getValue").mockImplementation((name) => name === "feature_user_status");

        renderProfileSettings(toastRack, client, { startCustomStatus: true });

        expect(await screen.findByRole("textbox", { name: "What's your status?" })).toBeInTheDocument();
    });

    it("describes the profile in the help under its card, as other groups are described", () => {
        renderProfileSettings(toastRack, client);

        expect(screen.getByText("This is how you appear to others on the app.")).toHaveClass("mx_SettingsSection_help");
    });

    it("heads the card with the photo, the name as text and the username under it with its copy button", () => {
        vi.spyOn(OwnProfileStore.instance, "displayName", "get").mockReturnValue("Alice");
        renderProfileSettings(toastRack, client);

        const username = screen.getByRole("group", { name: "Username" });
        expect(username).toHaveTextContent(client.getSafeUserId());
        expect(within(username).getByRole("button", { name: "Copy" })).toBeInTheDocument();
        // No label drawn, and the name is no field until the pencil is pressed
        expect(screen.queryByText("Username")).toBeNull();
        expect(screen.queryByRole("textbox")).toBeNull();
        expect(username.previousElementSibling).toBe(screen.getByText("Alice"));
        expect(screen.getByText("Mocked AvatarSetting").closest(".mx_UserProfileSettings_profile")).toBe(
            username.closest(".mx_UserProfileSettings_profile"),
        );
        expect(screen.getByRole("button", { name: "Edit name" })).toBeInTheDocument();
    });

    it('is found by the settings search\'s "Display name", whose control is the pencil', () => {
        const { container } = renderProfileSettings(toastRack, client);
        container.id = "mx_tabpanel_USER_ACCOUNT_TAB";

        const stop = revealSetting("USER_ACCOUNT_TAB", "Profile", "Display Name");
        stop();

        expect(screen.getByRole("button", { name: "Edit name" })).toHaveFocus();
    });

    it("has no pencil when the homeserver doesn't let the name be changed", () => {
        vi.spyOn(OwnProfileStore.instance, "displayName", "get").mockReturnValue("Alice");
        renderProfileSettings(toastRack, client, { canSetDisplayName: false });

        expect(screen.getByText("Alice")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Edit name" })).toBeNull();
    });

    it("removes avatar", async () => {
        vi.spyOn(OwnProfileStore.instance, "avatarMxc", "get").mockReturnValue("mxc://example.org/my-avatar");
        renderProfileSettings(toastRack, client);

        expect(await screen.findByText("Mocked AvatarSetting")).toBeInTheDocument();
        expect(removeAvatarFn).toBeDefined();

        act(() => {
            removeAvatarFn();
        });

        expect(client.setAvatarUrl).toHaveBeenCalledWith("");
    });

    it("changes avatar", async () => {
        renderProfileSettings(toastRack, client);

        expect(await screen.findByText("Mocked AvatarSetting")).toBeInTheDocument();
        expect(changeAvatarFn).toBeDefined();

        const returnedMxcUri = "mxc://example.org/my-avatar";
        vi.mocked(client).uploadContent.mockResolvedValue({ content_uri: returnedMxcUri });

        const fileSentinel = {};
        await act(async () => {
            await changeAvatarFn(fileSentinel as File);
        });

        expect(client.uploadContent).toHaveBeenCalledWith(fileSentinel);
        expect(client.setAvatarUrl).toHaveBeenCalledWith(returnedMxcUri);
    });

    it("displays toast while uploading avatar", async () => {
        renderProfileSettings(toastRack, client);

        const clearToastFn = vi.fn();
        vi.mocked(toastRack.displayToast!).mockReturnValue(clearToastFn);

        expect(await screen.findByText("Mocked AvatarSetting")).toBeInTheDocument();
        expect(changeAvatarFn).toBeDefined();

        let resolveUploadPromise = (r: UploadResponse) => {};
        const uploadPromise = new Promise<UploadResponse>((r) => {
            resolveUploadPromise = r;
        });
        vi.mocked(client).uploadContent.mockReturnValue(uploadPromise);

        const fileSentinel = {};
        const changeAvatarActPromise = act(async () => {
            await changeAvatarFn(fileSentinel as File);
        });

        expect(toastRack.displayToast).toHaveBeenCalled();

        act(() => {
            resolveUploadPromise({ content_uri: "bloop" });
        });
        await changeAvatarActPromise;

        expect(clearToastFn).toHaveBeenCalled();
    });

    it("changes display name", async () => {
        vi.spyOn(OwnProfileStore.instance, "displayName", "get").mockReturnValue("Alice");
        renderProfileSettings(toastRack, client);

        await userEvent.click(screen.getByRole("button", { name: "Edit name" }));
        const field = screen.getByRole("textbox", { name: "Display Name" });
        expect(field).toHaveValue("Alice");
        await userEvent.clear(field);
        await userEvent.type(field, "The Value{Enter}");

        expect(client.setDisplayName).toHaveBeenCalledWith("The Value");
        expect(await screen.findByText("The Value")).toBeInTheDocument();
        expect(screen.queryByRole("textbox", { name: "Display Name" })).toBeNull();
    });

    it("displays error if changing display name fails", async () => {
        vi.spyOn(OwnProfileStore.instance, "displayName", "get").mockReturnValue("Alice");
        vi.mocked(client).setDisplayName.mockRejectedValue(new Error("Failed to set display name"));
        renderProfileSettings(toastRack, client);

        await userEvent.click(screen.getByRole("button", { name: "Edit name" }));
        await userEvent.type(screen.getByRole("textbox", { name: "Display Name" }), " Zattic{Enter}");

        expect(await screen.findByText("Unable to set display name")).toBeInTheDocument();
        expect(screen.getByRole("textbox", { name: "Display Name" })).toHaveValue("Alice Zattic");
    });

    it("resets on cancel", async () => {
        vi.spyOn(OwnProfileStore.instance, "displayName", "get").mockReturnValue("Alice");
        renderProfileSettings(toastRack, client);

        await userEvent.click(screen.getByRole("button", { name: "Edit name" }));
        await userEvent.type(screen.getByRole("textbox", { name: "Display Name" }), " Zattic");
        await userEvent.keyboard("{Escape}");

        expect(screen.queryByRole("textbox", { name: "Display Name" })).toBeNull();
        expect(screen.getByText("Alice")).toBeInTheDocument();
        expect(client.setDisplayName).not.toHaveBeenCalled();
    });

    it("displays confirmation dialog if no rooms are encrypted", async () => {
        const modalSpy = vi.spyOn(Modal, "createDialog");

        renderProfileSettings(toastRack, client);

        const signOutButton = await screen.findByText("Remove this device");
        await userEvent.click(signOutButton);

        expect(modalSpy).toHaveBeenCalled();

        // the dialog must not close on background click, only via its own buttons
        const { onBeforeClose } = modalSpy.mock.lastCall![5]!;
        await expect(onBeforeClose!("backgroundClick")).resolves.toBe(false);
        await expect(onBeforeClose!()).resolves.toBe(true);
    });

    it("displays confirmation dialog if rooms are encrypted", async () => {
        vi.spyOn(Modal, "createDialog");

        const mockRoom = mkStubRoom("!test:room", "Test Room", client);
        client.getRooms = vi.fn().mockReturnValue([mockRoom]);
        client.getCrypto = vi.fn().mockReturnValue({
            isEncryptionEnabledInRoom: vi.fn().mockReturnValue(true),
            getUserDeviceInfo: vi.fn().mockResolvedValue(new Map()),
        });

        renderProfileSettings(toastRack, client);

        const signOutButton = await screen.findByText("Remove this device");
        await userEvent.click(signOutButton);

        expect(Modal.createDialog).toHaveBeenCalled();
    });
});
