/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useMemo, useState } from "react";
import { fn } from "storybook/test";

import type { Meta, StoryObj } from "@storybook/react-vite";
import {
    PlaybackSpeedButtonView,
    type PlaybackSpeedButtonViewActions,
    type PlaybackSpeedButtonViewSnapshot,
} from "./PlaybackSpeedButtonView";
import { useMockedViewModel } from "../../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../../.storybook/withViewDocs";

type PlaybackSpeedButtonViewProps = PlaybackSpeedButtonViewSnapshot & PlaybackSpeedButtonViewActions;

/** The speeds Telement's pill cycles through. */
const SPEEDS = [1, 1.5, 2, 3];

const PlaybackSpeedButtonViewWrapperImpl = ({
    speed: initialSpeed,
    onClick,
}: PlaybackSpeedButtonViewProps): JSX.Element => {
    const [speed, setSpeed] = useState(initialSpeed);
    const snapshot = useMemo(() => ({ speed }), [speed]);
    const actions = useMemo(
        () => ({
            onClick: (): void => {
                setSpeed((current) => SPEEDS[(SPEEDS.indexOf(current) + 1) % SPEEDS.length]);
                onClick();
            },
        }),
        [onClick],
    );
    const vm = useMockedViewModel(snapshot, actions);

    // Beside a voice message's length, as in its bubble
    return (
        <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "var(--cpd-color-text-secondary)" }}>
            <span style={{ font: "var(--cpd-font-body-md-regular)" }}>00:07</span>
            <PlaybackSpeedButtonView vm={vm} />
        </div>
    );
};

const PlaybackSpeedButtonViewWrapper = withViewDocs(PlaybackSpeedButtonViewWrapperImpl, PlaybackSpeedButtonView);

const meta = {
    title: "Telement/Timeline Body/PlaybackSpeedButtonView",
    component: PlaybackSpeedButtonViewWrapper,
    tags: ["autodocs"],
    args: {
        speed: 1,
        onClick: fn(),
    },
} satisfies Meta<typeof PlaybackSpeedButtonViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

/** At the message's own speed. A click moves to 1.5×, 2×, 3× and back to 1×. */
export const Default: Story = {};

export const Faster: Story = { args: { speed: 1.5 } };
