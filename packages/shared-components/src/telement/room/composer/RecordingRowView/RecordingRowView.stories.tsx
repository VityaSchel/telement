/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ReactNode } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { RecordingRowView, type RecordingRowViewSnapshot } from "./RecordingRowView";
import { useMockedViewModel } from "../../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../../.storybook/withViewDocs";

const RecordingRowViewWrapperImpl = (snapshot: RecordingRowViewSnapshot): ReactNode => {
    const vm = useMockedViewModel(snapshot, {});
    // The composer's row is 51px tall
    return (
        <div style={{ height: 51 }}>
            <RecordingRowView vm={vm} />
        </div>
    );
};

const RecordingRowViewWrapper = withViewDocs(RecordingRowViewWrapperImpl, RecordingRowView);

const meta = {
    title: "Telement/Composer/RecordingRowView",
    component: RecordingRowViewWrapper,
    tags: ["autodocs"],
    args: {
        recordingTime: "0:05,42",
        recordingHint: "Slide to cancel",
        slideToCancel: true,
        dragX: 0,
        cancelProgress: 0,
        recordingRunning: true,
        recordingAnnouncement: "Recording a video message, 0:00",
    },
} satisfies Meta<typeof RecordingRowViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Holding: Story = {};

/** The hint fades as it follows the pointer toward canceling, which axe reads as too little contrast. */
export const SlidingToCancel: Story = {
    args: { dragX: -60, cancelProgress: 0.5 },
    parameters: { a11y: { config: { rules: [{ id: "color-contrast", enabled: false }] } } },
};

export const Locked: Story = {
    args: { recordingTime: "0:08,15", recordingHint: "Click outside of circle to cancel", slideToCancel: false },
};

export const Stopped: Story = {
    args: {
        recordingTime: "1:00,00",
        recordingHint: "Click outside of circle to cancel",
        slideToCancel: false,
        recordingRunning: false,
    },
};
