/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ReactNode } from "react";
import { fn } from "storybook/test";

import type { Meta, StoryObj } from "@storybook/react-vite";
import {
    RecordButtonView,
    RecordMode,
    RecordPhase,
    type RecordButtonViewActions,
    type RecordButtonViewSnapshot,
} from "./RecordButtonView";
import { useMockedViewModel } from "../../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../../.storybook/withViewDocs";

type RecordButtonViewProps = RecordButtonViewSnapshot & RecordButtonViewActions;

const RecordButtonViewWrapperImpl = ({
    onPressStart,
    onPressMove,
    onPressEnd,
    onPressCancel,
    onKeyboardStart,
    onToggleMode,
    onSend,
    onStop,
    ...snapshot
}: RecordButtonViewProps): ReactNode => {
    const vm = useMockedViewModel(snapshot, {
        onPressStart,
        onPressMove,
        onPressEnd,
        onPressCancel,
        onKeyboardStart,
        onToggleMode,
        onSend,
        onStop,
    });
    // The composer's corner, with room above for the lock, as far as it is dragged up, and beside for the round button
    const top = 220 - snapshot.dragY;
    return (
        <div style={{ display: "flex", justifyContent: "flex-end", padding: `${top}px 80px 80px 320px` }}>
            <RecordButtonView vm={vm} />
        </div>
    );
};

const RecordButtonViewWrapper = withViewDocs(RecordButtonViewWrapperImpl, RecordButtonView);

const meta = {
    title: "Telement/Composer/RecordButtonView",
    component: RecordButtonViewWrapper,
    tags: ["autodocs"],
    args: {
        mode: RecordMode.VIDEO,
        phase: RecordPhase.IDLE,
        label: "Video message",
        sendLabel: "Send video message",
        level: 0,
        dragX: 0,
        dragY: 0,
        lockProgress: 0,
        onPressStart: fn(),
        onPressMove: fn(),
        onPressEnd: fn(),
        onPressCancel: fn(),
        onKeyboardStart: fn(),
        onToggleMode: fn(),
        onSend: fn(),
        onStop: fn(),
    },
} satisfies Meta<typeof RecordButtonViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Video: Story = {};

export const Voice: Story = {
    args: { mode: RecordMode.VOICE, label: "Voice message", sendLabel: "Send voice message" },
};

export const ModeHint: Story = {
    args: { modeHint: "Hold to record video. Click to switch to voice." },
};

export const Holding: Story = {
    args: { phase: RecordPhase.HOLDING, level: 0.5 },
};

export const SlidingToCancel: Story = {
    args: { phase: RecordPhase.HOLDING, level: 0.2, dragX: -60 },
};

export const DraggingToLock: Story = {
    args: { phase: RecordPhase.HOLDING, level: 0.2, dragY: -60, lockProgress: 0.6 },
};

export const Locked: Story = {
    args: { phase: RecordPhase.LOCKED, level: 0.3 },
};

export const LockedVoice: Story = {
    args: {
        mode: RecordMode.VOICE,
        phase: RecordPhase.LOCKED,
        label: "Voice message",
        sendLabel: "Send voice message",
        stopLabel: "Stop recording",
        level: 0.3,
    },
};

export const Stopped: Story = {
    args: { phase: RecordPhase.STOPPED },
};
