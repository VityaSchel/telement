/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";

import Modal from "../../Modal";
import { ImagePackStore } from "./ImagePackStore";
import { ImagePackRoomType } from "./imagePackRoom";
import { openImportEditor, openPackEditor } from "./openPackEditor";
import { StickerPackEditorCloseGuard, StickerPackEditorDialog } from "./StickerPackEditorDialog";
import { makeRoom, packEvent, setUpStickerTestClient, type StickerTestClient } from "./__mocks__/stickerTestClient";

const MINE = "!mine:example.org";

describe("StickerPackEditorDialog", () => {
    let test: StickerTestClient;

    beforeEach(() => {
        test = setUpStickerTestClient();
        makeRoom(test, MINE, {
            type: ImagePackRoomType.Unstable,
            state: [
                packEvent(MINE, "moods", {
                    images: { grinning: { url: "mxc://example.org/grinning", body: "😀" } },
                    pack: { display_name: "Work moods" },
                }),
            ],
        });
    });

    afterEach(() => {
        act(() => Modal.forceCloseAllModals());
        ImagePackStore.of(test.client).destroy();
        vi.restoreAllMocks();
    });

    it("is titled Create a pack for a new pack and Edit pack for one that exists", () => {
        const { unmount } = render(<StickerPackEditorDialog client={test.client} onFinished={vi.fn()} />);
        expect(screen.getByRole("dialog", { name: "Create a pack" })).toBeInTheDocument();
        expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("");
        unmount();

        render(
            <StickerPackEditorDialog
                client={test.client}
                target={{ roomId: MINE, stateKey: "moods" }}
                onFinished={vi.fn()}
            />,
        );
        expect(screen.getByRole("dialog", { name: "Edit pack" })).toBeInTheDocument();
        expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Work moods");
        expect(screen.getByRole("button", { name: "😀" })).toBeInTheDocument();
    });

    it("closes from its × at once while nothing changed, and asks first once something did", async () => {
        const renderDialog = (onFinished: () => void, guard?: StickerPackEditorCloseGuard) =>
            render(
                <StickerPackEditorDialog
                    client={test.client}
                    target={{ roomId: MINE, stateKey: "moods" }}
                    guard={guard}
                    onFinished={onFinished}
                />,
            );
        const closedAtOnce = vi.fn();
        const { unmount } = renderDialog(closedAtOnce);
        await userEvent.click(screen.getByRole("button", { name: "Close dialog" }));
        await vi.waitFor(() => expect(closedAtOnce).toHaveBeenCalled());
        unmount();

        const onFinished = vi.fn();
        const guard = new StickerPackEditorCloseGuard();
        renderDialog(onFinished, guard);
        const createDialog = vi
            .spyOn(Modal, "createDialog")
            .mockReturnValue({ finished: Promise.resolve([false]) } as never);
        await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "!");
        await userEvent.click(screen.getByRole("button", { name: "Close dialog" }));
        await vi.waitFor(() => expect(createDialog).toHaveBeenCalled());
        expect(onFinished).not.toHaveBeenCalled();
        await expect(guard.confirmClose()).resolves.toBe(false);
    });

    it("is named by its own titles over the Settings dialog, whose title has the same ID, as are its questions", async () => {
        render(
            <>
                <h1 id="mx_BaseDialog_title">Settings: Stickers</h1>
                <StickerPackEditorDialog
                    client={test.client}
                    target={{ roomId: MINE, stateKey: "moods" }}
                    onFinished={vi.fn()}
                />
            </>,
        );
        expect(screen.getByRole("dialog", { name: "Edit pack" })).toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: "Delete pack" }));
        const deletion = await screen.findByRole("dialog", { name: "Delete Work moods?" });
        await userEvent.click(within(deletion).getByRole("button", { name: "Cancel" }));

        await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "!");
        await userEvent.click(screen.getByRole("button", { name: "Close dialog" }));
        expect(await screen.findByRole("dialog", { name: "Discard your changes?" })).toBeInTheDocument();
    });

    it("opens on an imported pack to review, saying once it closes whether Done saved it", async () => {
        const draft = {
            name: "Cats",
            stickers: [{ blob: new Blob(["cat"]), emoji: ["🐱"], kind: "still" as const, width: 512, height: 512 }],
            meta: {},
        };
        const createDialog = vi.spyOn(Modal, "createDialog");
        createDialog.mockReturnValueOnce({ finished: Promise.resolve([true]) } as never);
        await expect(openImportEditor(test.client, draft)).resolves.toBe(true);
        expect(createDialog.mock.calls[0][1]).toMatchObject({ client: test.client, target: undefined, draft });
        createDialog.mockReturnValueOnce({ finished: Promise.resolve([]) } as never);
        await expect(openImportEditor(test.client, draft)).resolves.toBe(false);
        createDialog.mockRestore();

        render(<StickerPackEditorDialog client={test.client} draft={draft} onFinished={vi.fn()} />);

        expect(screen.getByRole("dialog", { name: "Import a pack" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Delete pack" })).toBeNull();
        expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Cats");
        expect(screen.getByRole("button", { name: "🐱" })).toHaveAttribute("aria-busy", "true");
    });

    it("opens as a dialog that asks the editor before a click beside it closes it", async () => {
        const createDialog = vi
            .spyOn(Modal, "createDialog")
            .mockReturnValue({ finished: new Promise(() => {}) } as never);

        openPackEditor(test.client, { roomId: MINE, stateKey: "moods" });

        const [component, props, , , , options] = createDialog.mock.calls[0];
        expect(component).toBe(StickerPackEditorDialog);
        expect(props).toMatchObject({ client: test.client, target: { roomId: MINE, stateKey: "moods" } });
        const confirm = vi.fn(async () => false);
        (props as { guard: StickerPackEditorCloseGuard }).guard.attach(confirm);
        await expect(options!.onBeforeClose!("backgroundClick")).resolves.toBe(false);
        await expect(options!.onBeforeClose!()).resolves.toBe(true);
        expect(confirm).toHaveBeenCalledTimes(1);
    });
});
