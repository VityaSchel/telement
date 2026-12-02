/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ReactNode } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import patternUrl from "../../../../../../apps/web/res/img/telement/wallpaper/pattern.svg?url";
import { ChatWallpaperView, type ChatWallpaperViewSnapshot } from "./ChatWallpaperView";
import { useMockedViewModel } from "../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../.storybook/withViewDocs";

/** The wallpaper behind a timeline of 480 × 320 pixels. */
const ChatWallpaperViewWrapperImpl = (snapshot: ChatWallpaperViewSnapshot): ReactNode => {
    const vm = useMockedViewModel(snapshot, {});
    return (
        <div style={{ position: "relative", isolation: "isolate", width: 480, height: 320 }}>
            <ChatWallpaperView vm={vm} />
        </div>
    );
};

const ChatWallpaperViewWrapper = withViewDocs(ChatWallpaperViewWrapperImpl, ChatWallpaperView);

const meta = {
    title: "Telement/Timeline/ChatWallpaperView",
    component: ChatWallpaperViewWrapper,
    tags: ["autodocs"],
    args: {
        preset: "blue",
        step: 0,
        patternUrl,
    },
} satisfies Meta<typeof ChatWallpaperViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Blue: Story = {};

/** The gradient one step on, as after sending a message. */
export const BlueOneStep: Story = {
    args: { step: 1 },
};

export const Meadow: Story = {
    args: { preset: "meadow" },
};

export const Lavender: Story = {
    args: { preset: "lavender" },
};

export const Peach: Story = {
    args: { preset: "peach" },
};

export const PatternOnly: Story = {
    args: { preset: "pattern" },
};

export const BlueDark: Story = {
    globals: { theme: "dark" },
};

export const MeadowDark: Story = {
    args: { preset: "meadow" },
    globals: { theme: "dark" },
};
