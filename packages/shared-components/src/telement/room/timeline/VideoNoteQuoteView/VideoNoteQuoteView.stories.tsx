/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { fn } from "storybook/test";

import type { Meta, StoryObj } from "@storybook/react-vite";
import posterImage from "../../../../../static/element.png";
import { type MemberAvatarViewSnapshot } from "../../../../core/MemberAvatar/MemberAvatarView";
import { useMockedViewModel } from "../../../../core/viewmodel/useMockedViewModel";
import { type DisambiguatedProfileViewSnapshot } from "../../../../room/timeline/event-tile/EventTileView/DisambiguatedProfile";
import {
    ReplyTileView,
    type ReplyTileViewActions,
    type ReplyTileViewSnapshot,
} from "../../../../room/timeline/event-tile/EventTileView/ReplyTileView";
import { withViewDocs } from "../../../../../.storybook/withViewDocs";
import { VideoNoteQuoteView, type VideoNoteQuoteViewSnapshot } from "./VideoNoteQuoteView";

const VideoNoteQuoteViewWrapperImpl = (snapshot: VideoNoteQuoteViewSnapshot): JSX.Element => {
    const vm = useMockedViewModel(snapshot, {});
    return <VideoNoteQuoteView vm={vm} />;
};

const VideoNoteQuoteViewWrapper = withViewDocs(VideoNoteQuoteViewWrapperImpl, VideoNoteQuoteView);

/** The quote in the shared reply view, with Leo as the sender: in a message, or as the composer's excerpt. */
const InReplyTile = ({ excerpt, ...snapshot }: VideoNoteQuoteViewSnapshot & { excerpt?: boolean }): JSX.Element => {
    const avatarViewModel = useMockedViewModel<MemberAvatarViewSnapshot, Record<string, never>>(
        { id: "@leo:example.org", name: "Leo", size: "16px" },
        {},
    );
    const profileViewModel = useMockedViewModel<DisambiguatedProfileViewSnapshot, Record<string, never>>(
        { displayName: "Leo", emphasizeDisplayName: true },
        {},
    );
    const vm = useMockedViewModel<ReplyTileViewSnapshot, ReplyTileViewActions>(
        {
            href: "#/room/!example:example.org/$note",
            sender: { avatarViewModel, profileViewModel },
            body: <VideoNoteQuoteViewWrapperImpl {...snapshot} />,
        },
        { onClick: fn() },
    );
    return <ReplyTileView vm={vm} excerpt={excerpt} />;
};

const meta = {
    title: "Telement/Timeline Body/VideoNoteQuoteView",
    component: VideoNoteQuoteViewWrapper,
    tags: ["autodocs"],
    args: {
        label: "Video message",
        thumbnailSrc: posterImage,
    },
    decorators: [
        (Story) => (
            <div style={{ width: 320 }}>
                <Story />
            </div>
        ),
    ],
} satisfies Meta<typeof VideoNoteQuoteViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** While the still is decrypted, when media is hidden, or when the note has no still. */
export const WithoutThumbnail: Story = {
    args: { thumbnailSrc: undefined },
};

export const InReplyQuote: Story = {
    render: (args) => <InReplyTile {...args} />,
};

export const InComposerReplyPreview: Story = {
    render: (args) => <InReplyTile {...args} excerpt />,
};
