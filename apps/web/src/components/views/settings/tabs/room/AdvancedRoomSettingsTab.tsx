/*
Copyright 2024 New Vector Ltd.
Copyright 2019-2022 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type MouseEvent } from "react";
import { EventType, type Room } from "matrix-js-sdk/src/matrix";
import { ActionRowView, SettingsRowList } from "@element-hq/web-shared-components";

import { _t } from "../../../../../languageHandler";
import RoomUpgradeDialog from "../../../dialogs/RoomUpgradeDialog";
import Modal from "../../../../../Modal";
import dis from "../../../../../dispatcher/dispatcher";
import { Action } from "../../../../../dispatcher/actions";
import { type ViewRoomPayload } from "../../../../../dispatcher/payloads/ViewRoomPayload";
import SettingsTab from "../SettingsTab";
import { SettingsSection } from "../../shared/SettingsSection";
import { SettingsSubsection } from "../../shared/SettingsSubsection";
import { SettingsInfoRow } from "../../../../../telement/settings/SettingsInfoRow";

interface IProps {
    room: Room;
    closeSettingsFn(): void;
}

interface IRecommendedVersion {
    version: string;
    needsUpgrade: boolean;
    urgent: boolean;
}

interface IState {
    // This is eventually set to the value of room.getRecommendedVersion()
    upgradeRecommendation?: IRecommendedVersion;

    /** The room ID of this room's predecessor, if it exists. */
    oldRoomId?: string;

    /** The ID of tombstone event in this room's predecessor, if it exists. */
    oldEventId?: string;

    /** The via servers to use to find this room's predecessor, if it exists. */
    oldViaServers?: string[];

    upgraded?: boolean;
}

export default class AdvancedRoomSettingsTab extends React.Component<IProps, IState> {
    public constructor(props: IProps) {
        super(props);

        this.state = {};
    }

    public componentDidMount(): void {
        // we handle lack of this object gracefully later, so don't worry about it failing here.
        const room = this.props.room;
        void room.getRecommendedVersion().then((v) => {
            const tombstone = room.currentState.getStateEvents(EventType.RoomTombstone, "");

            const additionalStateChanges: Partial<IState> = {};
            const predecessor = room.findPredecessor();
            if (predecessor) {
                additionalStateChanges.oldRoomId = predecessor.roomId;
                additionalStateChanges.oldEventId = predecessor.eventId;
                additionalStateChanges.oldViaServers = predecessor.viaServers;
            }

            this.setState({
                upgraded: !!tombstone?.getContent().replacement_room,
                upgradeRecommendation: v,
                ...additionalStateChanges,
            });
        });
    }

    private upgradeRoom = (): void => {
        Modal.createDialog(RoomUpgradeDialog, { room: this.props.room });
    };

    private onOldRoomClicked = (e: MouseEvent): void => {
        e.preventDefault();
        e.stopPropagation();

        dis.dispatch<ViewRoomPayload>({
            action: Action.ViewRoom,
            room_id: this.state.oldRoomId,
            event_id: this.state.oldEventId,
            via_servers: this.state.oldViaServers,
        });
        this.props.closeSettingsFn();
    };

    public render(): React.ReactNode {
        const room = this.props.room;
        const isSpace = room.isSpaceRoom();

        let unfederatableSection: JSX.Element | undefined;
        if (room.currentState.getStateEvents(EventType.RoomCreate, "")?.getContent()["m.federate"] === false) {
            unfederatableSection = <p>{_t("room_settings|advanced|unfederated")}</p>;
        }

        let roomUpgradeButton: JSX.Element | undefined;
        let roomUpgradeWarning: JSX.Element | undefined;
        if (this.state.upgradeRecommendation && this.state.upgradeRecommendation.needsUpgrade && !this.state.upgraded) {
            roomUpgradeWarning = (
                <p className="mx_SettingsTab_warningText">
                    {_t(
                        "room_settings|advanced|room_upgrade_warning",
                        {},
                        {
                            b: (sub) => <strong>{sub}</strong>,
                            i: (sub) => <i>{sub}</i>,
                        },
                    )}
                </p>
            );
            roomUpgradeButton = (
                <ActionRowView onClick={this.upgradeRoom}>
                    {isSpace
                        ? _t("room_settings|advanced|space_upgrade_button")
                        : _t("room_settings|advanced|room_upgrade_button")}
                </ActionRowView>
            );
        }

        let oldRoomLink: JSX.Element | undefined;
        if (this.state.oldRoomId) {
            let copy: string;
            if (isSpace) {
                copy = _t("room_settings|advanced|space_predecessor", { spaceName: room.name ?? this.state.oldRoomId });
            } else {
                copy = _t("room_settings|advanced|room_predecessor", { roomName: room.name ?? this.state.oldRoomId });
            }

            oldRoomLink = <ActionRowView onClick={this.onOldRoomClicked}>{copy}</ActionRowView>;
        }

        // Telement: one group, as Telegram lists a chat's details: the ID and the version as rows with their values, then
        // what can be done, the older room and the upgrade, as accent rows, with what to know about them as help under
        // the card
        return (
            <SettingsTab>
                <SettingsSection>
                    <SettingsSubsection
                        heading={
                            room.isSpaceRoom()
                                ? _t("room_settings|advanced|information_section_space")
                                : _t("room_settings|advanced|information_section_room")
                        }
                        description={
                            (unfederatableSection || roomUpgradeWarning) && (
                                <>
                                    {unfederatableSection}
                                    {roomUpgradeWarning}
                                </>
                            )
                        }
                    >
                        <SettingsRowList>
                            <SettingsInfoRow
                                label={_t("room_settings|advanced|room_id")}
                                value={this.props.room.roomId}
                                copyable
                            />
                            <SettingsInfoRow
                                label={_t("room_settings|advanced|room_version_section")}
                                value={room.getVersion()}
                            />
                            {oldRoomLink}
                            {roomUpgradeButton}
                        </SettingsRowList>
                    </SettingsSubsection>
                </SettingsSection>
            </SettingsTab>
        );
    }
}
