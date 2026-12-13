/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type KeyboardEvent, useId } from "react";
import FocusLock from "react-focus-lock";
import { type MatrixClient, type MatrixEvent, THREAD_RELATION_TYPE } from "matrix-js-sdk/src/matrix";
import { StickerPackSheetView } from "@element-hq/web-shared-components";

import Modal from "../../Modal";
import { TimelineRenderingType } from "../../contexts/RoomContext";
import { ImagePackStore } from "./ImagePackStore";
import { stickerEntryFromContent } from "./stickerCollections";
import { getComposerReply } from "../composer/composerReplies";
import { SDKContextClass } from "../../contexts/SDKContextClass";
import type { PackLink } from "./packLink";
import {
    StickerPackSheetViewModel,
    type StickerPackSheetViewModelProps,
} from "../../viewmodels/telement/stickers/StickerPackSheetViewModel";

interface StickerPackSheetProps {
    vm: StickerPackSheetViewModel;
    /** Closes the sheet, as the dialog manager gives its dialogs. */
    onFinished: () => void;
}

/**
 * A sticker pack's preview, as a dialog: Telegram's sheet over the app, keeping the focus until it closes on Escape,
 * on its × or by clicking beside it.
 */
export function StickerPackSheet({ vm, onFinished }: Readonly<StickerPackSheetProps>): JSX.Element {
    const titleId = useId();

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
        // Its menu's keys reach here through the portal it opens in, and close only the menu
        if (event.key !== "Escape" || !event.currentTarget.contains(event.target as Node)) return;
        event.stopPropagation();
        onFinished();
    };

    return (
        <FocusLock
            returnFocus
            lockProps={{ "role": "dialog", "aria-modal": true, "aria-labelledby": titleId, onKeyDown }}
        >
            <StickerPackSheetView vm={vm} titleId={titleId} />
        </FocusLock>
    );
}

/**
 * Opens a sticker pack's preview over the app. Its view model lasts as long as the sheet is open rather than while it
 * shows: the app shows one dialog at a time, so a confirmation asked over the sheet takes it away until it closes, and
 * the sheet must come back as it was, following a pack that was shared meanwhile.
 */
export function openStickerPackSheet(props: Omit<StickerPackSheetViewModelProps, "onFinished">): void {
    let close = (): void => {};
    const vm = new StickerPackSheetViewModel({ ...props, onFinished: () => close() });
    const dialog = Modal.createDialog(StickerPackSheet, { vm }, "mx_TelementStickerPackSheet");
    close = dialog.close;
    void dialog.finished.then(() => vm.dispose());
}

/**
 * Opens the preview of the pack a sticker in a chat came from, or the sticker alone when its pack can't be read.
 * Stickers clicked in it go to the chat the sticker is in: the thread it was sent in, if any, as a reply to the message
 * that chat's composer is replying to, as the Stickers tab sends them.
 */
export function openStickerSheetForEvent(client: MatrixClient, event: MatrixEvent): void {
    const content = event.getContent();
    const sticker = stickerEntryFromContent(content);
    const room = client.getRoom(event.getRoomId());
    if (!sticker) return;
    const relation = event.getRelation();
    const threadId = relation?.rel_type === THREAD_RELATION_TYPE.name ? relation.event_id : undefined;
    openStickerPackSheet({
        client,
        target: {
            sticker,
            lookup: ImagePackStore.of(client).findPackForSticker(content, room?.roomId),
            sender: { userId: event.getSender() ?? "", name: event.sender?.name ?? event.getSender() ?? "" },
        },
        sendTo: room
            ? {
                  room,
                  threadId,
                  replyToEvent: getComposerReply(room.roomId, threadId),
                  context: threadId ? TimelineRenderingType.Thread : TimelineRenderingType.Room,
              }
            : undefined,
    });
}

/**
 * Opens the preview of the shared pack a link names, from its snapshot, without joining the pack's room. Stickers
 * clicked in it go to the chat being looked at, if any.
 */
export function openStickerSheetForLink(client: MatrixClient, link: PackLink): void {
    const roomId = SDKContextClass.instance.roomViewStore.getRoomId();
    const room = roomId ? client.getRoom(roomId) : null;
    openStickerPackSheet({
        client,
        target: { link },
        sendTo: room
            ? { room, replyToEvent: getComposerReply(room.roomId), context: TimelineRenderingType.Room }
            : undefined,
    });
}
