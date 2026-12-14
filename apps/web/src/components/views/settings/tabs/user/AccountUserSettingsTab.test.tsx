/*
Copyright 2024 New Vector Ltd.
Copyright 2023 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { describe, it, expect, beforeEach, afterEach, vi, type MockedObject } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "test-utils-rtl";
import {
    getMockClientWithEventEmitter,
    mockClientMethodsServer,
    mockClientMethodsUser,
    mockPlatformPeg,
    flushPromises,
    TestSDKContext,
} from "test-utils";
import React from "react";
import { type MatrixClient, ThreepidMedium } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import userEvent from "@testing-library/user-event";
import { ToastContext, ToastRack } from "@element-hq/web-shared-components";

import AccountUserSettingsTab from "./AccountUserSettingsTab";
import { SDKContext } from "../../../../../contexts/SDKContext";
import SettingsStore from "../../../../../settings/SettingsStore";
import { UIFeature } from "../../../../../settings/UIFeature";
import MatrixClientContext from "../../../../../contexts/MatrixClientContext";
import Modal from "../../../../../Modal";
import { OwnAccount } from "../../../../../telement/settings/OwnAccount";
import { OwnProfileStore } from "../../../../../stores/OwnProfileStore";
import { UPDATE_EVENT } from "../../../../../stores/AsyncStore";
import { hasModuleClass } from "../../../../../test/telement/moduleClass";

let changePasswordOnError: (e: Error) => void;
let changePasswordOnFinished: () => void;

vi.mock("../../ChangePassword", () => ({
    default: ({ onError, onFinished }: { onError: (e: Error) => void; onFinished: () => void }) => {
        changePasswordOnError = onError;
        changePasswordOnFinished = onFinished;
        return <button>Mock change password</button>;
    },
}));

describe("<AccountUserSettingsTab />", () => {
    const defaultProps = {
        closeSettingsFn: vi.fn(),
    };

    const userId = "@alice:server.org";
    let mockClient: MockedObject<MatrixClient>;

    let stores: TestSDKContext;

    const getComponent = () => (
        <MatrixClientContext.Provider value={mockClient}>
            <SDKContext.Provider value={stores}>
                <ToastContext.Provider value={new ToastRack()}>
                    <AccountUserSettingsTab {...defaultProps} />
                </ToastContext.Provider>
            </SDKContext.Provider>
        </MatrixClientContext.Provider>
    );

    beforeEach(() => {
        vi.spyOn(SettingsStore, "getValue").mockReturnValue(false);
        mockPlatformPeg();
        vi.clearAllMocks();
        vi.spyOn(SettingsStore, "getValue").mockRestore();
        vi.spyOn(logger, "error").mockRestore();

        mockClient = getMockClientWithEventEmitter({
            ...mockClientMethodsUser(userId),
            ...mockClientMethodsServer(),
            baseUrl: "https://example.org",
            getCapabilities: vi.fn(),
            getThreePids: vi.fn(),
            getIdentityServerUrl: vi.fn(),
            deleteThreePid: vi.fn(),
            getMediaConfig: vi.fn(),
            getAuthMetadata: vi.fn().mockRejectedValue(new Error("not implemented")),
            getSyncState: vi.fn().mockReturnValue("SYNCING"),
        });

        mockClient.getCapabilities.mockResolvedValue({});
        mockClient.getThreePids.mockResolvedValue({
            threepids: [],
        });
        mockClient.deleteThreePid.mockResolvedValue({
            id_server_unbind_result: "success",
        });

        stores = new TestSDKContext();
        stores._client = mockClient;
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("does not show account management link when not available", () => {
        const { queryByTestId } = render(getComponent());

        expect(queryByTestId("external-account-management-outer")).toBeFalsy();
        expect(queryByTestId("external-account-management-link")).toBeFalsy();
    });

    it("show account management link in expected format", async () => {
        const accountManagementLink = "https://id.server.org/my-account";
        mockClient.getAuthMetadata.mockResolvedValue({
            account_management_uri: accountManagementLink,
        } as any);

        render(getComponent());

        const manageAccountLink = await screen.findByRole("button", { name: "Manage account" });
        expect(manageAccountLink.getAttribute("href")).toMatch(accountManagementLink);
    });

    it("opens with the account management link the app already has, and without what it replaces", async () => {
        mockClient.getAuthMetadata.mockResolvedValue({ account_management_uri: "https://id.server.org/me" } as any);
        await OwnAccount.of(mockClient).load();
        mockClient.getAuthMetadata.mockReturnValue(new Promise(() => {}));

        render(getComponent());

        expect(screen.getByRole("button", { name: "Manage account" })).toBeInTheDocument();
        expect(screen.queryByText("Deactivate Account")).not.toBeInTheDocument();
    });

    it("opens with the profile the app already has, and shows the latest, though not over a name being edited", async () => {
        const displayName = vi.spyOn(OwnProfileStore.instance, "displayName", "get").mockReturnValue("Alice");
        vi.spyOn(OwnProfileStore.instance, "avatarMxc", "get").mockReturnValue("mxc://server.org/photo");
        render(getComponent());

        expect(screen.getByText("Alice")).toBeInTheDocument();
        expect(screen.getByRole("group", { name: "Profile picture" }).querySelector("img")).toHaveAttribute(
            "src",
            expect.stringContaining("/thumbnail/server.org/photo?"),
        );

        displayName.mockReturnValue("Alicia");
        act(() => void OwnProfileStore.instance.emit(UPDATE_EVENT));
        expect(screen.getByText("Alicia")).toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: "Edit name" }));
        const field = screen.getByRole("textbox", { name: "Display Name" });
        expect(field).toHaveValue("Alicia");
        fireEvent.change(field, { target: { value: "Alice in Wonderland" } });
        displayName.mockReturnValue("Ally");
        act(() => void OwnProfileStore.instance.emit(UPDATE_EVENT));
        expect(field).toHaveValue("Alice in Wonderland");
    });

    describe("before the capabilities are fetched again", () => {
        beforeEach(() => {
            mockClient.getCapabilities.mockReturnValue(new Promise(() => {}));
        });

        it("opens with the profile text and controls of the capabilities the client already has", () => {
            mockClient.getCachedCapabilities.mockReturnValue({});
            render(getComponent());

            expect(screen.getByText("This is how you appear to others on the app.")).toBeInTheDocument();
            expect(screen.queryByText(/managed separately by an identity provider/)).not.toBeInTheDocument();
            expect(screen.getByRole("button", { name: "Edit name" })).toBeInTheDocument();
            expect(screen.getByRole("button", { name: "Mock change password" })).toBeInTheDocument();
        });

        it("describes changing the password in the help under the account's card", () => {
            mockClient.getCachedCapabilities.mockReturnValue({});
            render(getComponent());

            expect(
                screen.getByText("Set a new account password…").closest(".mx_SettingsSubsection_description"),
            ).not.toBeNull();
        });

        it("opens with the read-only profile when the cached capabilities forbid changing it", () => {
            mockClient.getCachedCapabilities.mockReturnValue({
                "m.set_displayname": { enabled: false },
                "m.set_avatar_url": { enabled: false },
            });
            render(getComponent());

            expect(screen.getByText(/managed separately by an identity provider/)).toBeInTheDocument();
            expect(screen.queryByRole("button", { name: "Edit name" })).not.toBeInTheDocument();
        });
    });

    describe("deactivate account", () => {
        it("should not render section when account deactivation feature is disabled", () => {
            vi.spyOn(SettingsStore, "getValue").mockImplementation(
                (settingName) => settingName !== UIFeature.Deactivate,
            );
            render(getComponent());

            expect(screen.queryByText("Deactivate Account")).not.toBeInTheDocument();
            expect(SettingsStore.getValue).toHaveBeenCalledWith(UIFeature.Deactivate);
        });
        it("should not render section when account is managed externally", async () => {
            vi.spyOn(SettingsStore, "getValue").mockImplementation(
                (settingName) => settingName === UIFeature.Deactivate,
            );
            // account is managed externally when we have delegated auth configured
            const accountManagementLink = "https://id.server.org/my-account";
            mockClient.getAuthMetadata.mockResolvedValue({
                account_management_uri: accountManagementLink,
            } as any);
            render(getComponent());

            await flushPromises();

            expect(screen.queryByText("Deactivate Account")).not.toBeInTheDocument();
        });
        it("should render section when account deactivation feature is enabled", () => {
            vi.spyOn(SettingsStore, "getValue").mockImplementation(
                (settingName) => settingName === UIFeature.Deactivate,
            );
            render(getComponent());

            expect(screen.getByTestId("account-management-section")).toMatchSnapshot();
        });
        it("should draw Deactivate account as a red row alone on its card, without a label saying it again", () => {
            vi.spyOn(SettingsStore, "getValue").mockImplementation(
                (settingName) => settingName === UIFeature.Deactivate,
            );
            render(getComponent());

            const row = screen.getByRole("button", { name: "Deactivate Account" });
            expect(hasModuleClass(row, "critical")).toBe(true);
            expect(row.parentElement).toHaveClass("mx_SettingsSubsection_content");
            expect(row.parentElement!.children).toHaveLength(1);
            expect(screen.getAllByText("Deactivate Account")).toHaveLength(1);
            expect(screen.queryByText("Account management")).not.toBeInTheDocument();
            expect(
                screen.getByText("Deactivating your account is a permanent action — be careful!"),
            ).toBeInTheDocument();
        });
        it("should display the deactivate account dialog when clicked", async () => {
            vi.spyOn(SettingsStore, "getValue").mockImplementation(
                (settingName) => settingName === UIFeature.Deactivate,
            );

            const finishedDeferred = Promise.withResolvers<[boolean]>();
            const createDialogFn = vi.fn().mockReturnValue({ finished: finishedDeferred.promise });
            vi.spyOn(Modal, "createDialog").mockImplementation(createDialogFn);

            render(getComponent());

            await userEvent.click(screen.getByRole("button", { name: "Deactivate Account" }));

            expect(createDialogFn).toHaveBeenCalled();
        });
        it("should close settings if account deactivated", async () => {
            vi.spyOn(SettingsStore, "getValue").mockImplementation(
                (settingName) => settingName === UIFeature.Deactivate,
            );

            const finishedDeferred = Promise.withResolvers<[boolean]>();
            const createDialogFn = vi.fn().mockReturnValue({ finished: finishedDeferred.promise });
            vi.spyOn(Modal, "createDialog").mockImplementation(createDialogFn);

            render(getComponent());

            await userEvent.click(screen.getByRole("button", { name: "Deactivate Account" }));

            finishedDeferred.resolve([true]);
            await flushPromises();

            expect(defaultProps.closeSettingsFn).toHaveBeenCalled();
        });
        it("should not close settings if account not deactivated", async () => {
            vi.spyOn(SettingsStore, "getValue").mockImplementation(
                (settingName) => settingName === UIFeature.Deactivate,
            );

            const finishedDeferred = Promise.withResolvers<[boolean]>();
            const createDialogFn = vi.fn().mockReturnValue({ finished: finishedDeferred.promise });
            vi.spyOn(Modal, "createDialog").mockImplementation(createDialogFn);

            render(getComponent());

            await userEvent.click(screen.getByRole("button", { name: "Deactivate Account" }));

            finishedDeferred.resolve([false]);
            await flushPromises();

            expect(defaultProps.closeSettingsFn).not.toHaveBeenCalled();
        });
    });

    describe("3pids", () => {
        beforeEach(() => {
            mockClient.getCapabilities.mockResolvedValue({
                "m.3pid_changes": {
                    enabled: true,
                },
            });

            mockClient.getThreePids.mockResolvedValue({
                threepids: [
                    {
                        medium: ThreepidMedium.Email,
                        address: "test@test.io",
                        validated_at: 1685067124552,
                        added_at: 1685067124552,
                    },
                    {
                        medium: ThreepidMedium.Phone,
                        address: "123456789",
                        validated_at: 1685067124552,
                        added_at: 1685067124552,
                    },
                ],
            });

            mockClient.getIdentityServerUrl.mockReturnValue(undefined);
        });

        it("should show loaders while 3pids load", () => {
            render(getComponent());

            expect(
                within(screen.getByTestId("mx_AccountEmailAddresses")).getByLabelText("Loading…"),
            ).toBeInTheDocument();
            expect(within(screen.getByTestId("mx_AccountPhoneNumbers")).getByLabelText("Loading…")).toBeInTheDocument();
        });

        it("should open with those the app already has, and show the latest once it has them", async () => {
            await OwnAccount.of(mockClient).load();
            const latest = Promise.withResolvers<Awaited<ReturnType<MatrixClient["getThreePids"]>>>();
            mockClient.getThreePids.mockReturnValue(latest.promise);
            render(getComponent());

            // Nothing of the first render waits for the server, so nothing moves when it answers
            expect(screen.getByText("test@test.io")).toBeInTheDocument();
            expect(screen.getByText("+123456789")).toBeInTheDocument();
            expect(screen.queryByLabelText("Loading…")).not.toBeInTheDocument();

            latest.resolve({
                threepids: [{ medium: ThreepidMedium.Email, address: "new@test.io", validated_at: 1, added_at: 1 }],
            });
            expect(await screen.findByText("new@test.io")).toBeInTheDocument();
            expect(screen.queryByText("test@test.io")).not.toBeInTheDocument();
            expect(screen.queryByText("+123456789")).not.toBeInTheDocument();
        });

        it("should keep showing those the app already has when the latest can't be loaded", async () => {
            await OwnAccount.of(mockClient).load();
            mockClient.getThreePids.mockRejectedValue(new Error("offline"));
            render(getComponent());
            await flushPromises();

            expect(screen.getByText("test@test.io")).toBeInTheDocument();
            expect(screen.queryByText("Unable to load email addresses")).not.toBeInTheDocument();
        });

        it("should display an error when there are none to show and they can't be loaded", async () => {
            mockClient.getThreePids.mockRejectedValue(new Error("offline"));
            render(getComponent());

            expect(await screen.findByText("Unable to load email addresses")).toBeInTheDocument();
            expect(screen.getByText("Unable to load phone numbers")).toBeInTheDocument();
        });

        it("should display 3pid email addresses and phone numbers", async () => {
            render(getComponent());

            await flushPromises();

            expect(screen.getByTestId("mx_AccountEmailAddresses")).toMatchSnapshot();
            expect(screen.getByTestId("mx_AccountPhoneNumbers")).toMatchSnapshot();
        });

        it("should allow removing an existing email addresses", async () => {
            render(getComponent());

            await flushPromises();

            const section = screen.getByTestId("mx_AccountEmailAddresses");

            fireEvent.click(within(section).getByText("Remove"));

            // confirm removal
            const dialog = await screen.findByRole("dialog", { name: "Remove test@test.io?" });
            fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));

            await waitFor(() =>
                expect(mockClient.deleteThreePid).toHaveBeenCalledWith(ThreepidMedium.Email, "test@test.io"),
            );
        });

        it("should allow adding a new email address", async () => {
            render(getComponent());

            await flushPromises();

            const section = screen.getByTestId("mx_AccountEmailAddresses");

            // just check the fields are enabled
            fireEvent.click(within(section).getByRole("button", { name: "Add Email Address" }));
            expect(within(section).getByLabelText("Email Address")).not.toBeDisabled();
            expect(within(section).getByText("Add")).not.toHaveAttribute("aria-disabled");
        });

        it("should allow removing an existing phone number", async () => {
            render(getComponent());

            await flushPromises();

            const section = screen.getByTestId("mx_AccountPhoneNumbers");

            fireEvent.click(within(section).getByText("Remove"));

            // confirm removal
            const dialog = await screen.findByRole("dialog", { name: "Remove +123456789?" });
            fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));

            await waitFor(() =>
                expect(mockClient.deleteThreePid).toHaveBeenCalledWith(ThreepidMedium.Phone, "123456789"),
            );
        });

        it("should allow adding a new phone number", async () => {
            render(getComponent());

            await flushPromises();

            const section = screen.getByTestId("mx_AccountPhoneNumbers");

            // just check the fields are enabled
            fireEvent.click(within(section).getByRole("button", { name: "Add Phone Number" }));
            expect(within(section).getByLabelText("Phone Number")).not.toBeDisabled();
        });

        it("should allow 3pid changes when capabilities does not have 3pid_changes", async () => {
            // We support as far back as v1.1 which doesn't have m.3pid_changes
            // so the behaviour for when it is missing has to be assume true
            mockClient.getCapabilities.mockResolvedValue({});

            render(getComponent());

            await flushPromises();

            const section = screen.getByTestId("mx_AccountEmailAddresses");

            // just check the fields are enabled
            fireEvent.click(within(section).getByRole("button", { name: "Add Email Address" }));
            expect(within(section).getByLabelText("Email Address")).not.toBeDisabled();
            expect(within(section).getByText("Add")).not.toHaveAttribute("aria-disabled");
        });

        describe("when 3pid changes capability is disabled", () => {
            beforeEach(() => {
                mockClient.getCapabilities.mockResolvedValue({
                    "m.3pid_changes": {
                        enabled: false,
                    },
                });
            });

            it("should not allow removing email addresses", async () => {
                render(getComponent());

                await flushPromises();

                const section = screen.getByTestId("mx_AccountEmailAddresses");

                expect(within(section).getByText("Remove")).toBeDisabled();
            });

            it("should not allow adding a new email addresses", async () => {
                render(getComponent());

                await flushPromises();

                const section = screen.getByTestId("mx_AccountEmailAddresses");

                // the form can't be opened
                expect(within(section).getByRole("button", { name: "Add Email Address" })).toBeDisabled();
            });

            it("should not allow removing phone numbers", async () => {
                render(getComponent());

                await flushPromises();

                const section = screen.getByTestId("mx_AccountPhoneNumbers");

                expect(within(section).getByText("Remove")).toBeDisabled();
            });

            it("should not allow adding a new phone number", async () => {
                render(getComponent());

                await flushPromises();

                const section = screen.getByTestId("mx_AccountPhoneNumbers");

                expect(within(section).getByRole("button", { name: "Add Phone Number" })).toBeDisabled();
            });
        });
    });

    describe("Password change", () => {
        beforeEach(() => {
            mockClient.getCapabilities.mockResolvedValue({
                "m.change_password": {
                    enabled: true,
                },
            });
        });

        it("should display a dialog if password change succeeded", async () => {
            const createDialogFn = vi.fn();
            vi.spyOn(Modal, "createDialog").mockImplementation(createDialogFn);

            render(getComponent());

            const changeButton = await screen.findByRole("button", { name: "Mock change password" });
            await userEvent.click(changeButton);

            expect(changePasswordOnFinished).toBeDefined();
            changePasswordOnFinished();

            expect(createDialogFn).toHaveBeenCalledWith(expect.anything(), {
                title: "Success",
                description: "Your password was successfully changed.",
            });
        });

        it("should display an error if password change failed", async () => {
            const ERROR_STRING =
                "Your password must contain exactly 5 lowercase letters, a box drawing character and the badger emoji.";

            const createDialogFn = vi.fn();
            vi.spyOn(Modal, "createDialog").mockImplementation(createDialogFn);

            render(getComponent());

            const changeButton = await screen.findByRole("button", { name: "Mock change password" });
            await userEvent.click(changeButton);

            expect(changePasswordOnError).toBeDefined();
            changePasswordOnError(new Error(ERROR_STRING));

            expect(createDialogFn).toHaveBeenCalledWith(expect.anything(), {
                title: "Error changing password",
                description: ERROR_STRING,
            });
        });
    });
});
