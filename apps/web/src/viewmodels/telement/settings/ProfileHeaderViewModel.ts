/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient } from "matrix-js-sdk/src/matrix";
import {
    BaseViewModel,
    type ProfileHeaderViewModel as ProfileHeaderViewModelInterface,
    type ProfileHeaderViewSnapshot,
} from "@element-hq/web-shared-components";

import { _t } from "../../../languageHandler";
import { UPDATE_EVENT } from "../../../stores/AsyncStore";
import { type OwnProfileStore } from "../../../stores/OwnProfileStore";

interface ProfileHeaderViewModelProps {
    /** The client of the account whose profile it is. */
    client: MatrixClient;
    /** Where the account's profile is kept, the cached one from the start and then the latest. */
    ownProfileStore: OwnProfileStore;
    /** Whether the homeserver lets the user change their name. */
    canSetDisplayName: boolean;
}

/**
 * View model of the header of the account's settings: the user's name, which a pencil turns into a field that saves it,
 * and their Matrix ID. The name follows the profile as it changes on this device or another; a name being typed is
 * kept.
 */
export class ProfileHeaderViewModel
    extends BaseViewModel<ProfileHeaderViewSnapshot, ProfileHeaderViewModelProps>
    implements ProfileHeaderViewModelInterface
{
    public constructor(props: ProfileHeaderViewModelProps) {
        super(props, {
            displayName: props.ownProfileStore.displayName ?? "",
            userId: props.client.getSafeUserId(),
            userIdLabel: _t("settings|general|username"),
            canEditName: props.canSetDisplayName,
            editingName: false,
            draftName: "",
            savingName: false,
            nameLabel: _t("settings|general|display_name"),
            savingLabel: _t("common|updating"),
        });

        this.disposables.trackListener(props.ownProfileStore, UPDATE_EVENT, this.onProfileUpdate);
    }

    private onProfileUpdate = (): void => {
        this.snapshot.merge({ displayName: this.props.ownProfileStore.displayName ?? "" });
    };

    /** Follows the homeserver's capabilities, which may arrive after the settings opened. */
    public setCanSetDisplayName(canSetDisplayName: boolean): void {
        this.snapshot.merge(
            canSetDisplayName ? { canEditName: true } : { canEditName: false, editingName: false, draftName: "" },
        );
    }

    public editName = (): void => {
        this.snapshot.merge({ editingName: true, draftName: this.snapshot.current.displayName, nameError: undefined });
    };

    public setDraftName = (draftName: string): void => {
        this.snapshot.merge({ draftName });
    };

    public cancelNameEdit = (): void => {
        this.snapshot.merge({ editingName: false, draftName: "", nameError: undefined });
    };

    public saveName = async (): Promise<void> => {
        const { draftName } = this.snapshot.current;
        this.snapshot.merge({ savingName: true, nameError: undefined });
        try {
            await this.props.client.setDisplayName(draftName);
        } catch (e) {
            this.snapshot.merge({ savingName: false, nameError: _t("settings|general|display_name_error") });
            throw e;
        }
        // The store hears of the new name from the server later; show it at once, or the Matrix ID for no name, as the
        // store does
        this.snapshot.merge({
            savingName: false,
            editingName: false,
            draftName: "",
            displayName: draftName || this.snapshot.current.userId,
        });
    };
}
