/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ReactNode } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import posterImage from "../../../../../static/element.png";
import demoVideo from "../../../../../static/videoBodyDemo.webm";
import {
    VideoNoteBodyView,
    VideoNoteBodyViewState,
    VideoNotePlaybackState,
    VideoNoteCorner,
    type VideoNoteBodyViewActions,
    type VideoNoteBodyViewSnapshot,
} from "./VideoNoteBodyView";
import { useMockedViewModel } from "../../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../../.storybook/withViewDocs";

type VideoNoteBodyViewProps = VideoNoteBodyViewSnapshot & VideoNoteBodyViewActions;

const VideoNoteBodyViewWrapperImpl = ({
    onPreviewClick,
    onToggle,
    onTimeUpdate,
    onEnded,
    onCancelUpload,
    onVisibilityChange,
    onHoverChange,
    onFloatingCornerChange,
    onStop,
    onPlaybackSpeedClick,
    ...snapshotProps
}: VideoNoteBodyViewProps): ReactNode => {
    const vm = useMockedViewModel(snapshotProps, {
        onPreviewClick,
        onToggle,
        onTimeUpdate,
        onEnded,
        onCancelUpload,
        onVisibilityChange,
        onHoverChange,
        onFloatingCornerChange,
        onStop,
        onPlaybackSpeedClick,
    });
    // The note floats in a corner of the timeline it scrolls in, which this box stands for
    return (
        <div style={{ position: "relative", height: 440, overflowY: "auto", contain: "paint", padding: 8 }}>
            <VideoNoteBodyView vm={vm} />
        </div>
    );
};

const VideoNoteBodyViewWrapper = withViewDocs(VideoNoteBodyViewWrapperImpl, VideoNoteBodyView);

const meta = {
    title: "Telement/Timeline Body/VideoNoteBodyView",
    component: VideoNoteBodyViewWrapper,
    tags: ["autodocs"],
    argTypes: {
        state: {
            options: Object.values(VideoNoteBodyViewState),
            control: { type: "select" },
        },
        playbackState: {
            options: Object.values(VideoNotePlaybackState),
            control: { type: "select" },
        },
        progress: { control: { type: "range", min: 0, max: 1, step: 0.01 } },
    },
    args: {
        state: VideoNoteBodyViewState.READY,
        diameter: 280,
        src: demoVideo,
        poster: posterImage,
        loopPreview: false,
        playbackState: VideoNotePlaybackState.PREVIEW,
        progress: 0,
        durationLabel: "0:05",
        toggleLabel: "Play video message",
        hiddenButtonLabel: "Show video",
        errorLabel: "Error decrypting video",
    },
} satisfies Meta<typeof VideoNoteBodyViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Still, as it is under reduced motion until hovered. */
export const Preview: Story = {};

/**
 * Looping silently on screen, with the muted mark at the top. The stories that play show the poster without a video,
 * so that their screenshots don't depend on the frame they are taken at.
 */
export const Looping: Story = {
    args: { loopPreview: true, src: undefined },
};

/** Where pictures are capped at 150px, as in the pinned messages card: a smaller muted mark, the length nearer the corner. */
export const Small: Story = {
    args: { diameter: 150, loopPreview: true, src: undefined },
};

/** Playing with sound, grown to 360px, with the thin white ring, the time played and the speed it plays at. */
export const Playing: Story = {
    args: {
        diameter: 360,
        src: undefined,
        playbackState: VideoNotePlaybackState.PLAYING,
        progress: 0.4,
        durationLabel: "0:02",
        playbackSpeed: 1,
        toggleLabel: "Pause video message",
    },
};

/** Playing with sound at twice its speed, which voice messages play at too. */
export const PlayingFaster: Story = {
    args: {
        ...Playing.args,
        playbackSpeed: 2,
    },
};

export const Paused: Story = {
    args: {
        diameter: 360,
        src: undefined,
        playbackState: VideoNotePlaybackState.PAUSED,
        progress: 0.4,
        durationLabel: "0:02",
        playbackSpeed: 1,
        toggleLabel: "Play video message",
    },
};

/** Scrolled away while playing: a 200px circle floating in the timeline's top right corner. */
export const Floating: Story = {
    args: {
        diameter: 360,
        src: undefined,
        playbackState: VideoNotePlaybackState.PLAYING,
        progress: 0.4,
        durationLabel: "0:02",
        playbackSpeed: 1,
        toggleLabel: "Pause video message",
        floating: { corner: VideoNoteCorner.TOP_RIGHT, stopLabel: "Stop video message" },
    },
};

/** A note this device sends, a third uploaded. */
export const Uploading: Story = {
    args: {
        loopPreview: true,
        src: undefined,
        upload: { progress: 0.35, cancelLabel: "Cancel sending" },
    },
};

export const Hidden: Story = {
    args: {
        state: VideoNoteBodyViewState.HIDDEN,
    },
};

export const Loading: Story = {
    args: {
        state: VideoNoteBodyViewState.LOADING,
    },
};

export const ErrorState: Story = {
    args: {
        state: VideoNoteBodyViewState.ERROR,
    },
};
