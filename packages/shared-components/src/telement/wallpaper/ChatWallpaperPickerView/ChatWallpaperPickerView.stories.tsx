/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ReactNode } from "react";
import { fn } from "storybook/test";

import type { Meta, StoryObj } from "@storybook/react-vite";
import patternUrl from "../../../../../../apps/web/res/img/telement/wallpaper/pattern.svg?url";
import {
    ChatWallpaperPickerView,
    type ChatWallpaperPickerViewActions,
    type ChatWallpaperPickerViewSnapshot,
} from "./ChatWallpaperPickerView";
import { useMockedViewModel } from "../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../.storybook/withViewDocs";

type ChatWallpaperPickerProps = ChatWallpaperPickerViewSnapshot & ChatWallpaperPickerViewActions;

/** The picker on a settings card 600px wide, where its six tiles fit on one row, on the settings pane. */
const ChatWallpaperPickerViewWrapperImpl = ({ select, ...snapshot }: ChatWallpaperPickerProps): ReactNode => {
    const vm = useMockedViewModel(snapshot, { select });
    return (
        <div style={{ padding: 16, backgroundColor: "var(--tl-color-bg-settings-pane)" }}>
            <div
                style={{
                    width: 600,
                    boxSizing: "border-box",
                    padding: 16,
                    borderRadius: 12,
                    backgroundColor: "var(--tl-color-bg-settings-card)",
                }}
            >
                <ChatWallpaperPickerView vm={vm} />
            </div>
        </div>
    );
};

const ChatWallpaperPickerViewWrapper = withViewDocs(ChatWallpaperPickerViewWrapperImpl, ChatWallpaperPickerView);

const meta = {
    title: "Telement/Settings/ChatWallpaperPickerView",
    component: ChatWallpaperPickerViewWrapper,
    tags: ["autodocs"],
    args: {
        selected: "none",
        patternUrl,
        select: fn(),
    },
} satisfies Meta<typeof ChatWallpaperPickerViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

/** None, the default. */
export const Default: Story = {};

export const BlueChosen: Story = {
    args: { selected: "blue" },
};

/** The tiles show each wallpaper's dark version in dark themes. */
export const Dark: Story = {
    args: { selected: "blue" },
    globals: { theme: "dark" },
};
