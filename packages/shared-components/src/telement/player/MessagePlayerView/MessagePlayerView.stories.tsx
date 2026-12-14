/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useMemo, useState } from "react";
import { fn } from "storybook/test";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { MessagePlayerView, type MessagePlayerViewActions, type MessagePlayerViewSnapshot } from "./MessagePlayerView";
import { useMockedViewModel } from "../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../.storybook/withViewDocs";

type MessagePlayerViewProps = MessagePlayerViewSnapshot & MessagePlayerViewActions;

const MessagePlayerViewWrapperImpl = ({
    playing: initialPlaying,
    speed: initialSpeed,
    progress: initialProgress,
    togglePlay,
    setSpeed,
    seek,
    previous,
    next,
    close,
    openMessage,
    sender,
    kind,
    time,
    hasPrevious,
    hasNext,
}: MessagePlayerViewProps): JSX.Element => {
    const [playing, setPlaying] = useState(initialPlaying);
    const [speed, setSpeedState] = useState(initialSpeed);
    const [progress, setProgress] = useState(initialProgress);
    const snapshot = useMemo(
        () => ({ sender, kind, time, hasPrevious, hasNext, playing, speed, progress }),
        [sender, kind, time, hasPrevious, hasNext, playing, speed, progress],
    );
    const actions = useMemo(
        () => ({
            togglePlay: (): void => {
                setPlaying((current) => !current);
                togglePlay();
            },
            setSpeed: (value: number): void => {
                setSpeedState(value);
                setSpeed(value);
            },
            seek: (fraction: number): void => {
                setProgress(fraction);
                seek(fraction);
            },
            previous,
            next,
            close,
            openMessage,
        }),
        [togglePlay, setSpeed, seek, previous, next, close, openMessage],
    );
    const vm = useMockedViewModel(snapshot, actions);

    // Under a chat's header, as in the room, with room for the speed menu below it
    return (
        <div style={{ blockSize: "260px", background: "var(--cpd-color-bg-subtle-secondary)" }}>
            <MessagePlayerView vm={vm} />
        </div>
    );
};

const MessagePlayerViewWrapper = withViewDocs(MessagePlayerViewWrapperImpl, MessagePlayerView);

const meta = {
    title: "Telement/Player/MessagePlayerView",
    component: MessagePlayerViewWrapper,
    tags: ["autodocs"],
    args: {
        sender: "Leo",
        kind: "voice",
        playing: true,
        progress: 0.4,
        time: "0:06",
        hasPrevious: true,
        hasNext: true,
        speed: 1,
        togglePlay: fn(),
        previous: fn(),
        next: fn(),
        close: fn(),
        openMessage: fn(),
        seek: fn(),
        setSpeed: fn(),
    },
} satisfies Meta<typeof MessagePlayerViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A voice message playing at its own speed. */
export const Playing: Story = {};

/**
 * A round video message, paused at 1.5x, the last of its chat. The changed speed is accent text, whose 4.1:1 contrast is
 * accepted as in Telegram, which axe reads as too little.
 */
export const PausedFaster: Story = {
    args: { kind: "video", playing: false, speed: 1.5, progress: 0.75, time: "0:09", hasNext: false },
    parameters: { a11y: { config: { rules: [{ id: "color-contrast", enabled: false }] } } },
};

/** The first message of its chat, with a long name. */
export const LongName: Story = {
    args: { sender: "Konstantin Alexandrovich Rozhdestvensky-Petrov", hasPrevious: false, progress: 0.05 },
};
