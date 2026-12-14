/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { EventType, type Room, type RoomState } from "matrix-js-sdk/src/matrix";
import { StickerPackListView, useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import { _t } from "../../languageHandler";
import { useMatrixClientContext } from "../../contexts/MatrixClientContext";
import { useRoomState } from "../../hooks/useRoomState";
import SettingsTab from "../../components/views/settings/tabs/SettingsTab";
import { SettingsSection } from "../../components/views/settings/shared/SettingsSection";
import { SettingsSubsection } from "../../components/views/settings/shared/SettingsSubsection";
import { ImagePackEventType } from "../stickers/imagePackEvents";
import {
    mayEditRoomPacks,
    RoomStickerPacksViewModel,
} from "../../viewmodels/telement/stickers/RoomStickerPacksViewModel";

/**
 * The power level a room's pack events need under either name, the lower one, as its power levels say:
 * `state_default` (Moderator) unless named.
 */
function packEditLevel(state: RoomState): number {
    const content = state.getStateEvents(EventType.RoomPowerLevels, "")?.getContent() ?? {};
    const levelOf = (type: string): number => {
        const level = content.events?.[type] ?? content.state_default;
        return typeof level === "number" ? level : 50;
    };
    return Math.min(levelOf(ImagePackEventType.Stable), levelOf(ImagePackEventType.Unstable));
}

/** Who may change the room's packs, as a sentence. */
function whoMayEdit(level: number): string {
    if (level === 100) return _t("telement|stickers|room_packs_who_admins");
    if (level === 50) return _t("telement|stickers|room_packs_who_moderators");
    return _t("telement|stickers|room_packs_who_level", { level });
}

interface RoomStickersSettingsTabProps {
    room: Room;
}

/**
 * Room settings › Stickers: the room's own packs, which its members see in their Stickers tab while they are in it,
 * with "Create a pack for this room" and Edit for whoever may change them, and Add to my stickers for the others; under
 * the card, who may change them.
 */
export function RoomStickersSettingsTab({ room }: Readonly<RoomStickersSettingsTabProps>): JSX.Element {
    const client = useMatrixClientContext();
    const vm = useCreateAutoDisposedViewModel(() => new RoomStickerPacksViewModel({ client, room }));
    const { level, canEdit } = useRoomState(room, (state) => ({
        level: packEditLevel(state),
        canEdit: mayEditRoomPacks(room, client.getSafeUserId()),
    }));
    const note = canEdit
        ? _t("telement|stickers|room_packs_editor_note")
        : _t("telement|stickers|room_packs_member_note");
    return (
        <SettingsTab>
            <SettingsSection>
                <SettingsSubsection
                    heading={_t("telement|stickers|room_packs")}
                    description={`${whoMayEdit(level)} ${note}`}
                >
                    <StickerPackListView vm={vm} />
                </SettingsSubsection>
            </SettingsSection>
        </SettingsTab>
    );
}
