/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ReactNode } from "react";
import { fn } from "storybook/test";

import type { Meta, StoryObj } from "@storybook/react-vite";
import {
    StickerPackSheetView,
    type StickerPackSheetViewActions,
    type StickerPackSheetViewSnapshot,
} from "./StickerPackSheetView";
import { useMockedViewModel } from "../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../.storybook/withViewDocs";
import { ballVideoSticker, emojiStickers } from "../stickers-mock";

type StickerPackSheetViewProps = StickerPackSheetViewSnapshot & StickerPackSheetViewActions;

const PARTY = emojiStickers(["🎉", "🎊", "🎈", "🎂", "🎁", "🎆", "🪩", "🏆", "✨", "💯"]);

const StickerPackSheetViewWrapperImpl = ({
    close,
    send,
    runAction,
    editPack,
    deletePack,
    toggleFavorite,
    ...snapshot
}: StickerPackSheetViewProps): ReactNode => {
    const vm = useMockedViewModel(snapshot, { close, send, runAction, editPack, deletePack, toggleFavorite });
    return (
        <div style={{ boxShadow: "var(--tl-shadow-floating)", width: "fit-content", borderRadius: 26 }}>
            <StickerPackSheetView vm={vm} />
        </div>
    );
};

const StickerPackSheetViewWrapper = withViewDocs(StickerPackSheetViewWrapperImpl, StickerPackSheetView);

const meta = {
    title: "Telement/Stickers/StickerPackSheetView",
    component: StickerPackSheetViewWrapper,
    tags: ["autodocs"],
    args: {
        title: "Party time",
        stickers: PARTY,
        action: { kind: "add", label: "Add 10 stickers" },
        note: "Saved to your own packs. Later changes in Weekend hikes won't reach your copy.",
        canEdit: false,
        canDelete: false,
        canSend: true,
        busy: false,
        animation: "loop",
        close: fn(),
        send: fn(),
        runAction: fn(),
        editPack: fn(),
        deletePack: fn(),
        toggleFavorite: fn(),
    },
} satisfies Meta<typeof StickerPackSheetViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A pack the user can read but hasn't added: adding it copies it. */
export const NotAdded: Story = {};

/** A pack the user added, or one another client enabled. */
export const Added: Story = {
    args: { action: { kind: "remove", label: "Remove 10 stickers" }, note: undefined },
};

/** A pack the user made: Edit pack, and Delete pack in the "…" menu. */
export const OwnPack: Story = {
    args: { title: "Daily moods", action: undefined, note: undefined, canEdit: true, canDelete: true },
};

/** The legacy personal pack of older apps. */
export const LegacyPack: Story = {
    args: { title: "From other apps", action: { kind: "move", label: "Move to Telement's packs" }, note: undefined },
};

/** A sticker whose pack Telement can't read. */
export const PackNotShared: Story = {
    args: {
        title: "Sticker",
        stickers: emojiStickers(["🦊"]),
        single: { emoji: "🦊", explanation: "This pack isn't shared, so only Mira can add it.", favorite: false },
        action: undefined,
        note: undefined,
    },
};

/** A sticker bridged from Telegram, with a link to its pack there. */
export const PackElsewhere: Story = {
    args: {
        title: "Sticker",
        stickers: emojiStickers(["🐸"]),
        single: {
            emoji: "🐸",
            explanation: "This sticker comes from a pack outside Matrix.",
            favorite: true,
            link: "https://t.me/addstickers/frogs",
        },
        action: undefined,
        note: undefined,
    },
};

/** A pack of video stickers, which show their still until hovered with looping off, as here. */
export const VideoStickers: Story = {
    args: {
        title: "Bouncing",
        animation: "hover",
        stickers: [
            ...["⚽", "🏀", "🎾", "🏐"].map((emoji) => ballVideoSticker(emoji, emoji)),
            ...emojiStickers(["🥳", "😎"]),
        ],
        action: { kind: "add", label: "Add 6 stickers" },
    },
};
