/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";

import Modal from "../../Modal";
import { ImagePackStore } from "./ImagePackStore";
import { ImagePackRoomType } from "./imagePackRoom";
import { openPackEditor } from "./openPackEditor";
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

    it("opens as a dialog that asks the editor before a click beside it closes it", async () => {
        const createDialog = vi.spyOn(Modal, "createDialog").mockReturnValue({} as never);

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
