/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { fn } from "storybook/test";
import { IconButton } from "@vector-im/compound-web";
import CopyIcon from "@vector-im/compound-design-tokens/assets/web/icons/copy";

import type { Meta, StoryObj } from "@storybook/react-vite";
import {
    ProfileHeaderView,
    type ProfileHeaderViewActions,
    type ProfileHeaderViewProps,
    type ProfileHeaderViewSnapshot,
} from "./ProfileHeaderView";
import { useMockedViewModel } from "../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../.storybook/withViewDocs";
import { Avatar } from "../../core/Avatar";
import { SettingsStoryCard } from "../SettingsStoryCard";

type ProfileHeaderViewStoryProps = ProfileHeaderViewSnapshot &
    ProfileHeaderViewActions &
    Omit<ProfileHeaderViewProps, "vm" | "avatar" | "userIdButton">;

/** The header at the top of a settings card, as the Account tab starts, with a letter avatar and a copy button. */
const ProfileHeaderViewWrapperImpl = ({
    editName,
    setDraftName,
    cancelNameEdit,
    saveName,
    children,
    ...snapshot
}: ProfileHeaderViewStoryProps): JSX.Element => {
    const vm = useMockedViewModel(snapshot, { editName, setDraftName, cancelNameEdit, saveName });
    return (
        <SettingsStoryCard>
            <ProfileHeaderView
                vm={vm}
                avatar={<Avatar id={snapshot.userId} name={snapshot.displayName} size="64px" />}
                userIdButton={
                    <IconButton size="28px" style={{ padding: "4px" }} tooltip="Copy">
                        <CopyIcon />
                    </IconButton>
                }
            >
                {children}
            </ProfileHeaderView>
        </SettingsStoryCard>
    );
};

const ProfileHeaderViewWrapper = withViewDocs(ProfileHeaderViewWrapperImpl, ProfileHeaderView);

const meta = {
    title: "Telement/Settings/ProfileHeaderView",
    component: ProfileHeaderViewWrapper,
    tags: ["autodocs"],
    args: {
        displayName: "Nora",
        userId: "@nora:studio.example",
        userIdLabel: "Username",
        canEditName: true,
        editingName: false,
        draftName: "",
        savingName: false,
        nameLabel: "Display name",
        savingLabel: "Updating…",
        editName: fn(),
        setDraftName: fn(),
        cancelNameEdit: fn(),
        saveName: fn(),
    },
} satisfies Meta<typeof ProfileHeaderViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The name turned into a field by the pencil. */
export const Editing: Story = {
    args: { editingName: true, draftName: "Nora" },
};

/** The server refused the name. */
export const EditingWithError: Story = {
    args: { editingName: true, draftName: "Nora Lindqvist", nameError: "Unable to set display name" },
};

/** The server doesn't let the user change their name. */
export const NameNotEditable: Story = {
    args: { canEditName: false },
};

/** A name and a username too long for the card: the name is cut short and the username breaks. */
export const LongNames: Story = {
    args: {
        displayName: "Nora Lindqvist of the Studio's Design Team, Product and Brand",
        userId: "@nora.lindqvist.design.team:studio.example.org",
    },
};
