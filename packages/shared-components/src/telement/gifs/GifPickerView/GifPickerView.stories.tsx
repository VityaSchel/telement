/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ReactNode } from "react";
import { fn, userEvent } from "storybook/test";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { GifPickerView, type GifPickerViewActions, type GifPickerViewSnapshot } from "./GifPickerView";
import { useMockedViewModel } from "../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../.storybook/withViewDocs";
import { MOCK_GIF_TABS, mockGifs } from "../gifs-mock";

type GifPickerViewProps = GifPickerViewSnapshot & GifPickerViewActions;

const GifPickerViewWrapperImpl = ({
    selectTab,
    search,
    submitSearch,
    send,
    removeSavedGif,
    loadMore,
    retry,
    dismissPrivacyNotice,
    ...snapshot
}: GifPickerViewProps): ReactNode => {
    const vm = useMockedViewModel(snapshot, {
        selectTab,
        search,
        submitSearch,
        send,
        removeSavedGif,
        loadMore,
        retry,
        dismissPrivacyNotice,
    });
    return (
        <div style={{ width: 340, border: "1px solid var(--cpd-color-border-interactive-secondary)" }}>
            <GifPickerView vm={vm} />
        </div>
    );
};

const GifPickerViewWrapper = withViewDocs(GifPickerViewWrapperImpl, GifPickerView);

const meta = {
    title: "Telement/GIFs/GifPickerView",
    component: GifPickerViewWrapper,
    tags: ["autodocs"],
    args: {
        tabs: MOCK_GIF_TABS,
        selectedTab: "trending",
        query: "",
        gifs: mockGifs(24),
        status: "ready",
        more: "available",
        showsSavedGifs: false,
        showPrivacyNotice: false,
        animation: "loop",
        selectTab: fn(),
        search: fn(),
        submitSearch: fn(),
        send: fn(),
        removeSavedGif: fn(),
        loadMore: fn(),
        retry: fn(),
        dismissPrivacyNotice: fn(),
    },
} satisfies Meta<typeof GifPickerViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Retry is accent text, whose 4.1:1 on white Telement accepts (TELEMENT.md › Colors, type and components). */
const accentRetry: Story["parameters"] = {
    a11y: { config: { rules: [{ id: "color-contrast", enabled: false }] } },
};

/** Trending, with the user's GIFs and the emoji in the strip. */
export const Default: Story = {};

/** The user's GIFs, which the tab opens on when they have some. */
export const YourGifs: Story = {
    args: { selectedTab: "saved", gifs: mockGifs(7, 5), more: "none", showsSavedGifs: true },
};

/** A right-clicked GIF of the user's: its menu removes it from their GIFs. */
export const YourGifsMenu: Story = {
    args: YourGifs.args,
    parameters: {
        a11y: {
            config: {
                // The open menu hides the tab under it from assistive technologies
                rules: [{ id: "aria-hidden-focus", enabled: false }],
            },
        },
    },
    play: async ({ canvas }) => {
        const target = await canvas.findByRole("button", { name: "GIF 7" });
        const { left, top, width, height } = target.getBoundingClientRect();
        // Where a pointer in the GIF's middle would open the menu
        const coords = { clientX: left + width / 2, clientY: top + height / 2 };
        await userEvent.pointer({ keys: "[MouseRight]", target, coords });
    },
};

/** Before the user has GIFs of their own: no clock. */
export const WithoutYourGifs: Story = {
    args: { tabs: MOCK_GIF_TABS.slice(1) },
};

/** Once per account, the line saying that GIPHY sees the searches. */
export const PrivacyNotice: Story = {
    args: { showPrivacyNotice: true },
};

/** Gray cells while GIPHY answers. */
export const Loading: Story = {
    args: { query: "popcorn", gifs: [], status: "loading", more: "none" },
};

/** The next page loading at the grid's end. */
export const LoadingMore: Story = {
    args: { gifs: mockGifs(6), more: "loading" },
};

/** The next page failed: Retry at the grid's end. */
export const MoreFailed: Story = {
    args: { gifs: mockGifs(6), more: "failed" },
    parameters: accentRetry,
};

export const NoResults: Story = {
    args: { query: "xqzt", gifs: [], status: "noResults", more: "none" },
};

/** The key's searches are used up for now: GIPHY's 429. */
export const RateLimited: Story = {
    args: { query: "popcorn", gifs: [], status: "rateLimited", more: "none" },
};

export const Offline: Story = {
    args: { gifs: [], status: "offline", more: "none" },
    parameters: accentRetry,
};

export const Unavailable: Story = {
    args: { gifs: [], status: "unavailable", more: "none" },
    parameters: accentRetry,
};

/** GIPHY rejected the key. */
export const BadKey: Story = {
    args: { query: "popcorn", gifs: [], status: "badKey", more: "none" },
};
