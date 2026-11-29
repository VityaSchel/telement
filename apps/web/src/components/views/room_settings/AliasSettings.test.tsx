/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import { EventType, type MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";
import { clearAllModals, stubClient } from "test-utils";

import AliasSettings from "./AliasSettings";
import MatrixClientContext from "../../../contexts/MatrixClientContext";

describe("AliasSettings", () => {
    const roomId = "!room:example.org";
    let client: MatrixClient;

    beforeEach(() => {
        client = stubClient();
        vi.mocked(client.getDomain).mockReturnValue("example.org");
        vi.mocked(client.getLocalAliases).mockResolvedValue({ aliases: ["#local:example.org"] });
        client.deleteAlias = vi.fn().mockResolvedValue({});
    });

    afterEach(async () => {
        await clearAllModals();
    });

    function renderSettings(): void {
        render(
            <MatrixClientContext.Provider value={client}>
                <AliasSettings
                    roomId={roomId}
                    canSetCanonicalAlias
                    canSetAliases
                    hidePublishSetting
                    canonicalAliasEvent={
                        new MatrixEvent({
                            type: EventType.RoomCanonicalAlias,
                            state_key: "",
                            content: { alias: "#main:example.org", alt_aliases: ["#published:example.org"] },
                        })
                    }
                />
            </MatrixClientContext.Provider>,
        );
    }

    /** The × of an address in one of the lists. */
    const removeButton = (address: string): HTMLElement =>
        within(
            screen.getByText(address, { selector: ".mx_EditableItem_item" }).closest<HTMLElement>(".mx_EditableItem")!,
        ).getByRole("button", { name: "Remove" });

    /** The confirmation dialog that opens, with its title, its text and its buttons in order. */
    async function confirmation(): Promise<{ dialog: HTMLElement; title: string; text: string; buttons: string[] }> {
        const dialog = await screen.findByRole("dialog");
        expect(dialog).toHaveClass("mx_QuestionDialog", "mx_Dialog_fixedWidth");
        return {
            dialog,
            title: within(dialog).getByRole("heading").textContent!,
            text: dialog.querySelector(".mx_Dialog_content")!.textContent!,
            buttons: [...dialog.querySelectorAll(".mx_Dialog_buttons button")].map((button) => button.textContent!),
        };
    }

    it("asks in the app's confirmation dialog before unpublishing an address, not in its row", async () => {
        renderSettings();

        await userEvent.click(removeButton("#published:example.org"));

        const { dialog, title, text, buttons } = await confirmation();
        expect(title).toBe("Remove #published:example.org?");
        expect(text).toBe("This address won't be published anymore. It isn't deleted from its server.");
        expect(buttons).toEqual(["Cancel", "Remove"]);
        expect(within(dialog).getByRole("button", { name: "Remove" })).toHaveClass("mx_Dialog_primary", "danger");
        expect(screen.queryByText("Are you sure?")).toBeNull();
        expect(removeButton("#published:example.org")).toBeInTheDocument();

        await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(client.sendStateEvent).not.toHaveBeenCalled();
    });

    it("unpublishes the address once Remove is chosen", async () => {
        renderSettings();

        await userEvent.click(removeButton("#published:example.org"));
        const { dialog } = await confirmation();
        await userEvent.click(within(dialog).getByRole("button", { name: "Remove" }));

        await waitFor(() =>
            expect(client.sendStateEvent).toHaveBeenCalledWith(
                roomId,
                EventType.RoomCanonicalAlias,
                { alias: "#main:example.org", alt_aliases: [] },
                "",
            ),
        );
    });

    it("asks before deleting a local address, saying it is deleted from the server, and deletes it", async () => {
        renderSettings();
        await userEvent.click(screen.getByText("Show more"));

        await userEvent.click(await waitFor(() => removeButton("#local:example.org")));

        const { dialog, title, text, buttons } = await confirmation();
        expect(title).toBe("Remove #local:example.org?");
        expect(text).toBe(
            "This address will be deleted from example.org, and people won't be able to join with it anymore.",
        );
        expect(buttons).toEqual(["Cancel", "Remove"]);
        expect(client.deleteAlias).not.toHaveBeenCalled();
        await userEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
        await waitFor(() => expect(client.deleteAlias).toHaveBeenCalledWith("#local:example.org"));
    });
});
