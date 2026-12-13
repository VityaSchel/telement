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
import { EventType, THREAD_RELATION_TYPE } from "matrix-js-sdk/src/matrix";
import { mkEvent } from "test-utils";

import Modal from "../../Modal";
import { TimelineRenderingType } from "../../contexts/RoomContext";
import { ImagePackStore } from "./ImagePackStore";
import { openStickerPackSheet, openStickerSheetForEvent, StickerPackSheet } from "./StickerPackSheet";
import {
    StickerPackSheetViewModel,
    type StickerPackSheetViewModelProps,
} from "../../viewmodels/telement/stickers/StickerPackSheetViewModel";
import { setComposerReply } from "../composer/composerReplies";
import { makeRoom, packEvent, setUpStickerTestClient, type StickerTestClient } from "./__mocks__/stickerTestClient";

const ROOM = "!hikes:example.org";
const fox = { url: "mxc://example.org/fox", body: "🦊", info: {} };

/** A dialog that stays open. */
const dialog = (): object => ({ close: vi.fn(), finished: new Promise(() => {}) });

const sheetVm = (props: unknown): StickerPackSheetViewModel => (props as { vm: StickerPackSheetViewModel }).vm;

/** What the sheet opened with, which its view model keeps. */
const sheetProps = (props: unknown): StickerPackSheetViewModelProps =>
    (sheetVm(props) as unknown as { props: StickerPackSheetViewModelProps }).props;

describe("StickerPackSheet", () => {
    let test: StickerTestClient;

    beforeEach(() => {
        test = setUpStickerTestClient();
        makeRoom(test, ROOM, {
            name: "Weekend hikes",
            state: [
                packEvent(ROOM, "trail", {
                    images: { tent: { url: "mxc://example.org/tent" } },
                    pack: { display_name: "Trail days" },
                }),
            ],
        });
    });

    afterEach(() => {
        if (vi.isMockFunction(Modal.createDialog)) {
            for (const [, props] of vi.mocked(Modal.createDialog).mock.calls) sheetVm(props).dispose();
        }
        ImagePackStore.of(test.client).destroy();
        vi.restoreAllMocks();
    });

    it("opens the pack a sticker in a chat came from, sending stickers back to its thread", () => {
        const createDialog = vi.spyOn(Modal, "createDialog").mockReturnValue(dialog() as never);
        const event = mkEvent({
            event: true,
            type: EventType.Sticker,
            room: ROOM,
            user: "@mira:example.org",
            content: {
                "url": "mxc://example.org/tent",
                "body": "⛺",
                "info": {},
                "m.relates_to": { rel_type: THREAD_RELATION_TYPE.name, event_id: "$root" },
            },
        });

        openStickerSheetForEvent(test.client, event);

        const [component, props, className] = createDialog.mock.calls[0];
        expect(component).toBe(StickerPackSheet);
        expect(className).toBe("mx_TelementStickerPackSheet");
        expect(sheetProps(props)).toMatchObject({
            target: {
                sticker: { url: "mxc://example.org/tent", body: "⛺" },
                lookup: { kind: "pack", pack: { name: "Trail days" } },
                sender: { userId: "@mira:example.org" },
            },
            sendTo: { room: test.rooms.get(ROOM), threadId: "$root", context: TimelineRenderingType.Thread },
        });
    });

    it("sends to the room for a sticker outside threads, and opens nothing for one without an image", () => {
        const createDialog = vi.spyOn(Modal, "createDialog").mockReturnValue(dialog() as never);
        const event = (content: object) =>
            mkEvent({ event: true, type: EventType.Sticker, room: ROOM, user: "@mira:example.org", content });

        openStickerSheetForEvent(test.client, event({ body: "🦊" }));
        openStickerSheetForEvent(test.client, event(fox));

        expect(createDialog).toHaveBeenCalledTimes(1);
        expect(sheetProps(createDialog.mock.calls[0][1])).toMatchObject({
            target: { lookup: { kind: "none" } },
            sendTo: { threadId: undefined, context: TimelineRenderingType.Room },
        });
    });

    it("sends stickers as a reply to the message the composer of the sticker's chat is replying to", () => {
        const createDialog = vi.spyOn(Modal, "createDialog").mockReturnValue(dialog() as never);
        const event = (content: object) =>
            mkEvent({ event: true, type: EventType.Sticker, room: ROOM, user: "@mira:example.org", content });
        const reply = mkEvent({
            event: true,
            type: "m.room.message",
            room: ROOM,
            user: "@leo:example.org",
            content: {},
        });
        const threadReply = mkEvent({
            event: true,
            type: "m.room.message",
            room: ROOM,
            user: "@ana:example.org",
            content: {},
        });
        setComposerReply(ROOM, null, reply);
        setComposerReply(ROOM, "$root", threadReply);

        openStickerSheetForEvent(test.client, event(fox));
        openStickerSheetForEvent(
            test.client,
            event({ ...fox, "m.relates_to": { rel_type: THREAD_RELATION_TYPE.name, event_id: "$root" } }),
        );
        setComposerReply(ROOM, null);
        openStickerSheetForEvent(test.client, event(fox));
        setComposerReply(ROOM, "$root");

        expect(createDialog.mock.calls.map(([, props]) => sheetProps(props).sendTo)).toEqual([
            expect.objectContaining({ threadId: undefined, replyToEvent: reply }),
            expect.objectContaining({ threadId: "$root", replyToEvent: threadReply }),
            expect.objectContaining({ replyToEvent: undefined }),
        ]);
    });

    it("keeps its view model while another dialog covers it, until it closes", async () => {
        let finish!: () => void;
        const close = vi.fn();
        const createDialog = vi.spyOn(Modal, "createDialog").mockReturnValue({
            close,
            finished: new Promise<void>((resolve) => (finish = resolve)),
        } as never);
        openStickerPackSheet({ client: test.client, target: { sticker: fox, lookup: { kind: "none" } } });
        const { vm } = createDialog.mock.calls[0][1] as { vm: StickerPackSheetViewModel };

        const shown = render(<StickerPackSheet vm={vm} onFinished={vi.fn()} />);
        shown.unmount();
        expect(vm.isDisposed).toBe(false);
        render(<StickerPackSheet vm={vm} onFinished={vi.fn()} />);
        expect(screen.getByRole("dialog", { name: "Sticker" })).toBeInTheDocument();

        vm.close();
        expect(close).toHaveBeenCalled();
        finish();
        await vi.waitFor(() => expect(vm.isDisposed).toBe(true));
    });

    it("is a dialog named by its title, which closes on Escape", async () => {
        const onFinished = vi.fn();
        const vm = new StickerPackSheetViewModel({
            client: test.client,
            target: { sticker: fox, lookup: { kind: "none" } },
            onFinished: vi.fn(),
        });
        render(<StickerPackSheet vm={vm} onFinished={onFinished} />);

        expect(screen.getByRole("dialog", { name: "Sticker" })).toBeInTheDocument();
        screen.getByRole("button", { name: "Add to favorites" }).focus();
        await userEvent.keyboard("[Escape]");

        expect(onFinished).toHaveBeenCalled();
        vm.dispose();
    });
});
