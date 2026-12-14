/*
Copyright 2025 New Vector Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type ChangeEventHandler, useCallback } from "react";
import { Field, InlineField, Label, RadioInput, Root, SettingsToggleInput } from "@vector-im/compound-web";

import { type MediaPreviewConfig, MediaPreviewValue } from "../../../../../@types/media_preview";
import { _t } from "../../../../../languageHandler";
import { useSettingValue } from "../../../../../hooks/useSettings";
import SettingsStore from "../../../../../settings/SettingsStore";
import { SettingLevel } from "../../../../../settings/SettingLevel";
import { SettingsSubsection } from "../../shared/SettingsSubsection";

/**
 * Telement: the "Hide avatars of room and inviter" toggle on its own, so that it stays in "Moderation and safety" while
 * the choices of media to show are a group of their own ({@link MediaPreviewAccountSettings}), as Telegram groups each
 * list of choices.
 */
export const InviteAvatarsAccountSetting: React.FC = () => {
    const currentMediaPreview = useSettingValue("mediaPreviewConfig");

    const avatarOnChange = useCallback<ChangeEventHandler<HTMLInputElement>>(
        (evt) => {
            void SettingsStore.setValue("mediaPreviewConfig", null, SettingLevel.ACCOUNT, {
                ...currentMediaPreview,
                // Switch is inverted. "Hide avatars..."
                invite_avatars: evt.target.checked ? MediaPreviewValue.Off : MediaPreviewValue.On,
            });
        },
        [currentMediaPreview],
    );

    return (
        <Root className="mx_MediaPreviewAccountSetting_Form">
            <SettingsToggleInput
                name="hide_avatars"
                label={_t("settings|media_preview|hide_avatars")}
                checked={currentMediaPreview.invite_avatars === MediaPreviewValue.Off}
                onChange={avatarOnChange}
            />
        </Root>
    );
};

/**
 * The choices of media to show in the timeline, for the account or for one room. Telement: they are a group of their
 * own, labelled above their card, so the group's label ("Show media in timeline") and help are its subsection's heading
 * and description.
 */
export const MediaPreviewAccountSettings: React.FC<{ roomId?: string }> = ({ roomId }) => {
    const currentMediaPreview = useSettingValue("mediaPreviewConfig", roomId);

    const changeSetting = useCallback(
        (newValue: MediaPreviewConfig) => {
            void SettingsStore.setValue(
                "mediaPreviewConfig",
                roomId ?? null,
                roomId ? SettingLevel.ROOM_ACCOUNT : SettingLevel.ACCOUNT,
                newValue,
            );
        },
        [roomId],
    );

    const mediaPreviewOnChangeOff = useCallback<ChangeEventHandler<HTMLInputElement>>(
        (event) => {
            if (!event.target.checked) {
                return;
            }
            changeSetting({
                ...currentMediaPreview,
                media_previews: MediaPreviewValue.Off,
            });
        },
        [changeSetting, currentMediaPreview],
    );

    const mediaPreviewOnChangePrivate = useCallback<ChangeEventHandler<HTMLInputElement>>(
        (event) => {
            if (!event.target.checked) {
                return;
            }
            changeSetting({
                ...currentMediaPreview,
                media_previews: MediaPreviewValue.Private,
            });
        },
        [changeSetting, currentMediaPreview],
    );

    const mediaPreviewOnChangeOn = useCallback<ChangeEventHandler<HTMLInputElement>>(
        (event) => {
            if (!event.target.checked) {
                return;
            }
            changeSetting({
                ...currentMediaPreview,
                media_previews: MediaPreviewValue.On,
            });
        },
        [changeSetting, currentMediaPreview],
    );

    return (
        <SettingsSubsection
            heading={_t("settings|media_preview|media_preview_label")}
            description={_t("settings|media_preview|media_preview_description")}
            legacy={false}
        >
            <Root className="mx_MediaPreviewAccountSetting_Form">
                {/* Explict label here because htmlFor is not supported for linking to radiogroups */}
                <Field
                    id="mx_media_previews"
                    role="radiogroup"
                    name="media_previews"
                    aria-label={_t("settings|media_preview|media_preview_label")}
                >
                    <InlineField
                        name="media_preview_off"
                        className="mx_MediaPreviewAccountSetting_Radio"
                        control={
                            <RadioInput
                                id="mx_media_previews_off"
                                checked={currentMediaPreview.media_previews === MediaPreviewValue.Off}
                                onChange={mediaPreviewOnChangeOff}
                            />
                        }
                    >
                        <Label htmlFor="mx_media_previews_off">{_t("settings|media_preview|hide_media")}</Label>
                    </InlineField>
                    {!roomId && (
                        <InlineField
                            name="mx_media_previews_private"
                            className="mx_MediaPreviewAccountSetting_Radio"
                            control={
                                <RadioInput
                                    id="mx_media_previews_private"
                                    checked={currentMediaPreview.media_previews === MediaPreviewValue.Private}
                                    onChange={mediaPreviewOnChangePrivate}
                                />
                            }
                        >
                            <Label htmlFor="mx_media_previews_private">
                                {_t("settings|media_preview|show_in_private")}
                            </Label>
                        </InlineField>
                    )}
                    <InlineField
                        name="media_preview_on"
                        className="mx_MediaPreviewAccountSetting_Radio"
                        control={
                            <RadioInput
                                id="mx_media_previews_on"
                                checked={currentMediaPreview.media_previews === MediaPreviewValue.On}
                                onChange={mediaPreviewOnChangeOn}
                            />
                        }
                    >
                        <Label htmlFor="mx_media_previews_on">{_t("settings|media_preview|show_media")}</Label>
                    </InlineField>
                </Field>
            </Root>
        </SettingsSubsection>
    );
};
