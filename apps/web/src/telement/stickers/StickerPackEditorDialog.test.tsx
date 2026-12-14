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
import { openImportEditor, openPackEditor, type PackEditorTarget } from "./openPackEditor";
import { StickerPackEditorDialog } from "./StickerPackEditorDialog";
import { StickerPackEditorViewModel } from "../../viewmodels/telement/stickers/StickerPackEditorViewModel";
import { makeRoom, packEvent, setUpStickerTestClient, type StickerTestClient } from "./__mocks__/stickerTestClient";

const MINE = "!mine:example.org";
const MOODS: PackEditorTarget = { roomId: MINE, stateKey: "moods" };

interface EditorDialogProps {
    vm: StickerPackEditorViewModel;
    title: string;
}

describe("StickerPackEditorDialog", () => {
    let test: StickerTestClient;

    const draft = {
        name: "Cats",
        stickers: [{ blob: new Blob(["cat"]), emoji: ["🐱"], kind: "still" as const, width: 512, height: 512 }],
        meta: {},
    };

    const editorFor = (target?: PackEditorTarget, onFinished = vi.fn()): StickerPackEditorViewModel =>
        new StickerPackEditorViewModel({ client: test.client, target, onFinished });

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

    it("is titled Create a pack for a new pack, Edit pack for one that exists and Import a pack for one to review", () => {
        const createDialog = vi
            .spyOn(Modal, "createDialog")
            .mockReturnValue({ close: vi.fn(), finished: new Promise(() => {}) } as never);
        openPackEditor(test.client);
        openPackEditor(test.client, MOODS);
        void openImportEditor(test.client, draft);
        const [created, edited, imported] = createDialog.mock.calls.map(([, props]) => props as EditorDialogProps);
        expect([created.title, edited.title, imported.title]).toEqual(["Create a pack", "Edit pack", "Import a pack"]);

        const { unmount } = render(<StickerPackEditorDialog {...created} onFinished={vi.fn()} />);
        expect(screen.getByRole("dialog", { name: "Create a pack" })).toBeInTheDocument();
        expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("");
        unmount();

        render(<StickerPackEditorDialog {...edited} onFinished={vi.fn()} />);
        expect(screen.getByRole("dialog", { name: "Edit pack" })).toBeInTheDocument();
        expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Work moods");
        expect(screen.getByRole("button", { name: "😀" })).toBeInTheDocument();
        for (const { vm } of [created, edited, imported]) vm.dispose();
    });

    it("closes from its × at once while nothing changed, and asks first once something did", async () => {
        const closedAtOnce = vi.fn();
        const unchanged = editorFor(MOODS, closedAtOnce);
        const { unmount } = render(<StickerPackEditorDialog vm={unchanged} title="Edit pack" onFinished={vi.fn()} />);
        await userEvent.click(screen.getByRole("button", { name: "Close dialog" }));
        await vi.waitFor(() => expect(closedAtOnce).toHaveBeenCalledWith(false));
        unmount();
        unchanged.dispose();

        const onFinished = vi.fn();
        const vm = editorFor(MOODS, onFinished);
        render(<StickerPackEditorDialog vm={vm} title="Edit pack" onFinished={vi.fn()} />);
        const createDialog = vi
            .spyOn(Modal, "createDialog")
            .mockReturnValue({ finished: Promise.resolve([false]) } as never);
        await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "!");
        await userEvent.click(screen.getByRole("button", { name: "Close dialog" }));
        await vi.waitFor(() => expect(createDialog).toHaveBeenCalled());
        expect(onFinished).not.toHaveBeenCalled();
        vm.dispose();
    });

    it("is named by its own titles over the Settings dialog, whose title has the same ID, as are its questions", async () => {
        const vm = editorFor(MOODS);
        render(
            <>
                <h1 id="mx_BaseDialog_title">Settings: Stickers</h1>
                <StickerPackEditorDialog vm={vm} title="Edit pack" onFinished={vi.fn()} />
            </>,
        );
        expect(screen.getByRole("dialog", { name: "Edit pack" })).toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: "Delete pack" }));
        const deletion = await screen.findByRole("dialog", { name: "Delete Work moods?" });
        await userEvent.click(within(deletion).getByRole("button", { name: "Cancel" }));

        await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "!");
        await userEvent.click(screen.getByRole("button", { name: "Close dialog" }));
        expect(await screen.findByRole("dialog", { name: "Discard your changes?" })).toBeInTheDocument();
        vm.dispose();
    });

    it("opens on an imported pack to review, saying once it closes whether Done saved it", async () => {
        const createDialog = vi.spyOn(Modal, "createDialog");
        createDialog.mockReturnValueOnce({ close: vi.fn(), finished: Promise.resolve([true]) } as never);
        await expect(openImportEditor(test.client, draft)).resolves.toBe(true);
        createDialog.mockReturnValueOnce({ close: vi.fn(), finished: Promise.resolve([]) } as never);
        await expect(openImportEditor(test.client, draft)).resolves.toBe(false);
        const { vm } = createDialog.mock.calls[0][1] as EditorDialogProps;
        expect(vm.isDisposed).toBe(true);
        createDialog.mockRestore();

        const reviewed = new StickerPackEditorViewModel({ client: test.client, draft, onFinished: vi.fn() });
        render(<StickerPackEditorDialog vm={reviewed} title="Import a pack" onFinished={vi.fn()} />);

        expect(screen.queryByRole("button", { name: "Delete pack" })).toBeNull();
        expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Cats");
        expect(screen.getByRole("button", { name: "🐱" })).toHaveAttribute("aria-busy", "true");
        reviewed.dispose();
    });

    it("opens as a dialog that asks the editor before a click beside it closes it", async () => {
        const close = vi.fn();
        const createDialog = vi
            .spyOn(Modal, "createDialog")
            .mockReturnValue({ close, finished: new Promise(() => {}) } as never);

        openPackEditor(test.client, MOODS);

        const [component, props, , , , options] = createDialog.mock.calls[0];
        expect(component).toBe(StickerPackEditorDialog);
        const { vm } = props as EditorDialogProps;
        const confirmClose = vi.spyOn(vm, "confirmClose").mockResolvedValue(false);
        await expect(options!.onBeforeClose!("backgroundClick")).resolves.toBe(false);
        await expect(options!.onBeforeClose!()).resolves.toBe(true);
        expect(confirmClose).toHaveBeenCalledTimes(1);

        confirmClose.mockRestore();
        vm.close();
        await vi.waitFor(() => expect(close).toHaveBeenCalledWith(false));
        vm.dispose();
    });

    it("keeps its changes while a question covers it, until it closes", async () => {
        const createDialog = vi.spyOn(Modal, "createDialog");
        openPackEditor(test.client, MOODS);
        const { vm } = createDialog.mock.calls[0][1] as EditorDialogProps;
        await userEvent.type(await screen.findByRole("textbox", { name: "Name" }), "!");

        await userEvent.click(screen.getByRole("button", { name: "Delete pack" }));
        const deletion = await screen.findByRole("dialog", { name: "Delete Work moods?" });
        expect(screen.queryByRole("dialog", { name: "Edit pack" })).toBeNull();
        await userEvent.click(within(deletion).getByRole("button", { name: "Cancel" }));

        expect(await screen.findByRole("textbox", { name: "Name" })).toHaveValue("Work moods!");
        expect(vm.isDisposed).toBe(false);

        act(() => Modal.forceCloseAllModals());
        await vi.waitFor(() => expect(vm.isDisposed).toBe(true));
    });
});
