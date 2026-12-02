/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ReactNode } from "react";
import { fn } from "storybook/test";

import type { Meta, StoryObj } from "@storybook/react-vite";
import {
    StickerPickerView,
    type StickerPickerSection,
    type StickerPickerSticker,
    type StickerPickerViewActions,
    type StickerPickerViewSnapshot,
} from "./StickerPickerView";
import { useMockedViewModel } from "../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../.storybook/withViewDocs";
import { ballVideoSticker, emojiImage, emojiStickers } from "../stickers-mock";

type StickerPickerViewProps = StickerPickerViewSnapshot & StickerPickerViewActions;

function stickers(emoji: string[], favorites: string[] = []): StickerPickerSticker[] {
    return emojiStickers(emoji).map((sticker) => ({ ...sticker, favorite: favorites.includes(sticker.label) }));
}

const FAVORITES = ["😍", "👍", "❤️", "😹", "🙏"];

const SECTIONS: StickerPickerSection[] = [
    { id: "favorites", kind: "favorites", title: "Favorites", stickers: stickers(FAVORITES, FAVORITES) },
    {
        id: "recent",
        kind: "recent",
        title: "Recent",
        stickers: stickers(["🥶", "🙏", "🥳", "😂", "🦊", "😎", "🤗", "🤣", "🐼", "👏"], FAVORITES),
    },
    {
        id: "trail",
        kind: "pack",
        title: "Trail days",
        stickers: stickers(["🏕️", "🌄", "🌲", "🍄", "🌋", "⛅", "🌈", "❄️", "🚲", "🛶", "🍂", "🌊"]),
    },
    {
        id: "moods",
        kind: "pack",
        title: "Daily moods",
        stickers: stickers(
            ["😀", "😂", "🤣", "😭", "😉", "😍", "🤩", "🥳", "🫠", "🙃", "🥲", "😊", "😏", "😋"],
            FAVORITES,
        ),
    },
    { id: "critters", kind: "pack", title: "Critters", stickers: stickers(["😺", "😹", "😻", "🙀", "🐼", "🦊"]) },
];

const TABS: StickerPickerViewSnapshot["tabs"] = [
    { id: "favorites", kind: "favorites", label: "Favorites" },
    { id: "recent", kind: "recent", label: "Recent" },
    { id: "trail", kind: "pack", label: "Trail days", iconSrc: emojiImage("⛰️") },
    { id: "moods", kind: "pack", label: "Daily moods", iconSrc: emojiImage("😊") },
    { id: "critters", kind: "pack", label: "Critters", iconSrc: emojiImage("😺") },
];

const StickerPickerViewWrapperImpl = ({
    search,
    send,
    toggleFavorite,
    removeFromRecent,
    clearRecent,
    viewPack,
    dismissEncryptionNotice,
    createPack,
    runSectionAction,
    ...snapshot
}: StickerPickerViewProps): ReactNode => {
    const vm = useMockedViewModel(snapshot, {
        search,
        send,
        toggleFavorite,
        removeFromRecent,
        clearRecent,
        viewPack,
        dismissEncryptionNotice,
        createPack,
        runSectionAction,
    });
    return (
        <div style={{ width: 340, border: "1px solid var(--cpd-color-border-interactive-secondary)" }}>
            <StickerPickerView vm={vm} />
        </div>
    );
};

const StickerPickerViewWrapper = withViewDocs(StickerPickerViewWrapperImpl, StickerPickerView);

const meta = {
    title: "Telement/Stickers/StickerPickerView",
    component: StickerPickerViewWrapper,
    tags: ["autodocs"],
    args: {
        tabs: TABS,
        sections: SECTIONS,
        query: "",
        empty: false,
        showEncryptionNotice: false,
        animation: "loop",
        search: fn(),
        send: fn(),
        toggleFavorite: fn(),
        removeFromRecent: fn(),
        clearRecent: fn(),
        viewPack: fn(),
        dismissEncryptionNotice: fn(),
        createPack: fn(),
        runSectionAction: fn(),
    },
} satisfies Meta<typeof StickerPickerViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Favorites, recent stickers and packs, each with a tab in the strip. */
export const Default: Story = {};

/** In an encrypted room, once per account. */
export const EncryptionNotice: Story = {
    args: { showEncryptionNotice: true },
};

/** The legacy personal pack of older apps, with the offer to move it. */
export const LegacyPack: Story = {
    args: {
        tabs: [{ id: "legacy", kind: "pack", label: "From other apps", iconSrc: emojiImage("🎉") }],
        sections: [
            {
                id: "legacy",
                kind: "pack",
                title: "From other apps",
                stickers: stickers(["🎉", "🎊", "🎈"]),
                action: "Move to Telement's packs",
            },
        ],
    },
};

/** What a search found: stickers without a header, then the packs whose name matched. */
export const SearchResults: Story = {
    args: {
        query: "cat",
        sections: [{ id: "results", kind: "results", stickers: stickers(["😺", "😹", "😻", "🙀"]) }, SECTIONS[4]],
    },
};

export const NoResults: Story = {
    args: { query: "zebra", sections: [] },
};

/** No packs, favorites or recent stickers yet: what to do next, and Create a pack. */
export const Empty: Story = {
    args: { empty: true, tabs: [], sections: [] },
};

/**
 * Video stickers, as Telegram's are and as Telement converts its animated ones: transparent WebM that loops while on
 * screen, or, as here with looping off, shows its still and plays while hovered.
 */
export const VideoStickers: Story = {
    args: {
        animation: "hover",
        tabs: [{ id: "balls", kind: "pack", label: "Bouncing", iconSrc: ballVideoSticker().stillSrc }],
        sections: [
            {
                id: "balls",
                kind: "pack",
                title: "Bouncing",
                stickers: [
                    ...["⚽", "🏀", "🎾"].map((emoji) => ({ ...ballVideoSticker(emoji, emoji), favorite: false })),
                    ...stickers(["🥳", "😎"]),
                ],
            },
        ],
    },
};
