/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";
import { PopOutIcon } from "@vector-im/compound-design-tokens/assets/web/icons";
import { useCreateAutoDisposedViewModel, useViewModel } from "@element-hq/web-shared-components";

import { _t } from "../../languageHandler";
import dis from "../../dispatcher/dispatcher";
import { Action } from "../../dispatcher/actions";
import { type ComposerInsertPayload } from "../../dispatcher/payloads/ComposerInsertPayload";
import { TimelineRenderingType } from "../../contexts/RoomContext";
import BaseCard from "../../components/views/right_panel/BaseCard";
import AccessibleButton from "../../components/views/elements/AccessibleButton";
import Heading from "../../components/views/typography/Heading";
import { ComposerDrawer, createComposerDrawerViewModel } from "./ComposerDrawer";
import { undockComposerDrawer } from "./composerDrawerPane";

/** Puts an emoji where the room's composer has its caret, as its own button's drawer does. */
function insertIntoRoomComposer(unicode: string): boolean {
    dis.dispatch<ComposerInsertPayload>({
        action: Action.ComposerInsert,
        text: unicode,
        timelineRenderingType: TimelineRenderingType.Room,
    });
    return true;
}

/** A docked drawer stays open after a sticker or GIF is sent and an emoji is picked. */
function stayOpen(): void {}

/**
 * The room composer's drawer, docked in the right panel as one of its panes: the standard header, titled after the open
 * tab, with a button showing the drawer above the composer again, over the drawer, which fills the pane. Emoji go where
 * the room's composer has its caret, and stickers and GIFs to the room, as a reply to the message the composer replies
 * to, if any. It stays open until the composer's button, Escape, another pane or that header button closes it.
 */
export function ComposerDrawerCard({ room }: Readonly<{ room: Room }>): JSX.Element {
    const vm = useCreateAutoDisposedViewModel(() => createComposerDrawerViewModel());
    const { tabs, activeTab } = useViewModel(vm);
    const title = tabs.find((tab) => tab.id === activeTab)?.label;

    const header = (
        <div className="mx_BaseCard_header_title">
            <Heading size="4" className="mx_BaseCard_header_title_heading" as="h1">
                {title}
            </Heading>
            <AccessibleButton
                className="mx_BaseCard_header_title_button--option"
                title={_t("telement|composer|undock_drawer")}
                onClick={() => void undockComposerDrawer(room.roomId)}
            >
                <PopOutIcon />
            </AccessibleButton>
        </div>
    );

    return (
        <BaseCard header={header} className="mx_TelementComposerDrawerCard" withoutScrollContainer>
            <ComposerDrawer vm={vm} room={room} addEmoji={insertIntoRoomComposer} onFinished={stayOpen} docked />
        </BaseCard>
    );
}
