/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ReactNode } from "react";
import { fn } from "storybook/test";

import type { Meta, StoryObj } from "@storybook/react-vite";
import {
    StickerPackListView,
    type StickerPackListItem,
    type StickerPackListViewActions,
    type StickerPackListViewSnapshot,
} from "./StickerPackListView";
import { useMockedViewModel } from "../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../.storybook/withViewDocs";
import { SettingsStoryCard } from "../../settings/SettingsStoryCard";
import { emojiImage } from "../stickers-mock";

type StickerPackListViewProps = StickerPackListViewSnapshot & StickerPackListViewActions;

const pack = (id: string, name: string, emoji: string, description: string, own = true): StickerPackListItem => ({
    id,
    name,
    description,
    iconSrc: emojiImage(emoji),
    openable: true,
    movable: true,
    action: own ? { kind: "delete", label: "Delete" } : { kind: "remove", label: "Remove" },
});

const PACKS: StickerPackListItem[] = [
    pack("moods", "Daily moods", "😊", "24 stickers"),
    pack("critters", "Critters", "🐱", "18 stickers"),
    pack("reactions", "Reactions", "👍", "16 stickers"),
    pack("party", "Party time", "🎉", "10 stickers · From Ana", false),
];

const StickerPackListViewWrapperImpl = ({
    createPack,
    importZip,
    importFromAccount,
    openPack,
    runAction,
    movePack,
    ...snapshot
}: StickerPackListViewProps): ReactNode => {
    const vm = useMockedViewModel(snapshot, {
        createPack,
        importZip,
        importFromAccount,
        openPack,
        runAction,
        movePack,
    });
    return (
        <SettingsStoryCard>
            <StickerPackListView vm={vm} />
        </SettingsStoryCard>
    );
};

const StickerPackListViewWrapper = withViewDocs(StickerPackListViewWrapperImpl, StickerPackListView);

const meta = {
    title: "Telement/Stickers/StickerPackListView",
    component: StickerPackListViewWrapper,
    tags: ["autodocs"],
    args: {
        createLabel: "Create a pack",
        packs: PACKS,
        createPack: fn(),
        importZip: fn(),
        importFromAccount: fn(),
        openPack: fn(),
        runAction: fn(),
        movePack: fn(),
    },
} satisfies Meta<typeof StickerPackListViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Settings › Stickers in the desktop app: Create a pack, Import from your Telegram account, Import a zip from the bot
 * with how to get one, whose name is a link leaving the app, underlined with the external icon, the packs the user made
 * with Delete, and a copy with Remove.
 */
export const Default: Story = {
    args: { importBot: "StickerZipBot", accountImport: true },
};

/** A pack in a room the user isn't in, and the legacy personal pack of older apps. */
export const UnavailableAndLegacy: Story = {
    args: {
        packs: [
            PACKS[0],
            {
                id: "away",
                name: "Unavailable pack",
                description: "This pack is in a room you're not in.",
                openable: false,
                movable: true,
                action: { kind: "remove", label: "Remove" },
            },
            {
                id: "legacy",
                name: "From other apps",
                description: "6 stickers",
                iconSrc: emojiImage("🦊"),
                openable: true,
                movable: false,
                action: { kind: "move", label: "Move to Telement's packs" },
            },
        ],
    },
};

/** A room's packs, for someone who may change them. */
export const RoomPacksEditable: Story = {
    args: {
        createLabel: "Create a pack for this room",
        packs: [
            {
                id: "trail",
                name: "Trail days",
                description: "12 stickers",
                iconSrc: emojiImage("🏕️"),
                iconRound: true,
                openable: true,
                movable: false,
                action: { kind: "edit", label: "Edit" },
            },
        ],
    },
};

/** A room's packs, for a member who may not change them. */
export const RoomPacksReadOnly: Story = {
    args: {
        createLabel: undefined,
        packs: [
            {
                id: "trail",
                name: "Trail days",
                description: "12 stickers",
                iconSrc: emojiImage("🏕️"),
                iconRound: true,
                openable: true,
                movable: false,
                action: { kind: "add", label: "Add to my stickers" },
            },
        ],
    },
};

/** A room without packs, for a member who may not create one. */
export const RoomWithoutPacks: Story = {
    args: { createLabel: undefined, packs: [], emptyText: "This room has no sticker packs." },
};
