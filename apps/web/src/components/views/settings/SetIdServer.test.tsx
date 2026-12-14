/*
Copyright 2025 New Vector Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, it, expect, afterAll, afterEach, beforeEach, vi } from "vitest";
import { render, waitFor } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import fetchMock from "@fetch-mock/vitest";
import { getMockClientWithEventEmitter, mockClientMethodsUser, mockClientMethodsServer } from "test-utils";

import SetIdServer from "./SetIdServer";
import MatrixClientContext from "../../../contexts/MatrixClientContext";
import { hasModuleClass } from "../../../test/telement/moduleClass";

describe("<SetIdServer />", () => {
    const userId = "@alice:server.org";

    const mockClient = getMockClientWithEventEmitter({
        ...mockClientMethodsUser(userId),
        ...mockClientMethodsServer(),
        getOpenIdToken: vi.fn().mockResolvedValue("a_token"),
        getTerms: vi.fn(),
        setAccountData: vi.fn(),
    });

    const getComponent = () => (
        <MatrixClientContext.Provider value={mockClient}>
            <SetIdServer missingTerms={false} />
        </MatrixClientContext.Provider>
    );

    afterAll(() => {
        vi.resetAllMocks();
    });

    it("renders expected fields", () => {
        const { asFragment } = render(getComponent());
        expect(asFragment()).toMatchSnapshot();
    });

    it("points its help, which is under the server's field, up to the field", () => {
        const { container } = render(getComponent());
        const help = container.querySelector(".mx_SettingsFieldset_description")!;

        expect(help).toHaveTextContent(/above\.$/);
        expect(help).not.toHaveTextContent("below");
    });

    describe("with an identity server", () => {
        beforeEach(() => {
            mockClient.getIdentityServerUrl.mockReturnValue("https://identity.example.org");
        });

        afterEach(() => {
            mockClient.getIdentityServerUrl.mockReturnValue(undefined);
        });

        it("offers to disconnect as a red row under the field, what that means in the help under it", () => {
            const { container, getByRole } = render(getComponent());
            const disconnect = getByRole("button", { name: "Disconnect" });

            expect(hasModuleClass(disconnect, "critical")).toBe(true);
            expect(disconnect).toHaveAttribute("data-settings-row");
            expect(disconnect.previousElementSibling).toHaveClass("mx_IdentityServerPicker");
            expect(disconnect.nextElementSibling).toBeNull();
            const help = container.querySelector(".mx_SettingsFieldset_description")!;
            expect([...help.querySelectorAll("p")].map((paragraph) => paragraph.textContent)).toEqual([
                "You are currently using identity.example.org to discover and be discoverable by existing contacts you know. You can change your identity server above.",
                "Disconnecting from your identity server will mean you won't be discoverable by other users and you won't be able to invite others by email or phone.",
            ]);
        });
    });

    it("should allow setting an identity server", async () => {
        const { getByLabelText, findByText, getByRole, findByRole } = render(getComponent());

        fetchMock.get("https://identity.example.org/_matrix/identity/v2", {
            body: {},
        });
        fetchMock.get("https://identity.example.org/_matrix/identity/v2/account", {
            body: { user_id: userId },
        });
        fetchMock.post("https://identity.example.org/_matrix/identity/v2/account/register", {
            body: { token: "foobar" },
        });

        const identServerField = getByLabelText("Enter a new identity server");
        await userEvent.type(identServerField, "https://identity.example.org");
        await userEvent.click(getByRole("button", { name: "Change" }));
        await userEvent.click(await findByRole("button", { name: "Continue" }));

        await expect(findByText("Your identity server has been changed")).resolves.toBeVisible();
    });

    it("should clear input on cancel", async () => {
        const { getByLabelText, findByRole } = render(getComponent());
        const identServerField = getByLabelText("Enter a new identity server");
        await userEvent.type(identServerField, "https://identity.example.org");
        await userEvent.click(await findByRole("button", { name: "Reset" }));
        expect((identServerField as HTMLInputElement).value).toEqual("");
    });

    it("should show error when an error occurs", async () => {
        const { getByLabelText, getByRole, getByText } = render(getComponent());

        fetchMock.get("https://invalid.example.org/_matrix/identity/v2", {
            body: {},
            status: 404,
        });
        fetchMock.get("https://invalid.example.org/_matrix/identity/v2/account", {
            body: {},
            status: 404,
        });
        fetchMock.post("https://invalid.example.org/_matrix/identity/v2/account/register", {
            body: {},
            status: 404,
        });

        const identServerField = getByLabelText("Enter a new identity server");
        await userEvent.type(identServerField, "https://invalid.example.org");
        await userEvent.click(getByRole("button", { name: "Change" }));

        await waitFor(
            () => {
                expect(getByText("Not a valid identity server (status code 404)")).toBeVisible();
            },
            { timeout: 3000 },
        );

        // Check the error vanishes when the input is edited.
        await userEvent.type(identServerField, "https://identity2.example.org");
        expect(() => getByText("Not a valid identity server (status code 404)")).toThrow();
    });
});
