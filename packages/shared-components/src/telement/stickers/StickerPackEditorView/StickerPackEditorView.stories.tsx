/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ReactNode } from "react";
import { fn, userEvent } from "storybook/test";

import type { Meta, StoryObj } from "@storybook/react-vite";
import {
    StickerPackEditorView,
    type StickerPackEditorSticker,
    type StickerPackEditorViewActions,
    type StickerPackEditorViewSnapshot,
} from "./StickerPackEditorView";
import { useMockedViewModel } from "../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../.storybook/withViewDocs";
import { ballVideoSticker, emojiImage, emojiStickers } from "../stickers-mock";

type StickerPackEditorViewProps = StickerPackEditorViewSnapshot & StickerPackEditorViewActions;

const MOODS: StickerPackEditorSticker[] = emojiStickers(["😀", "😂", "🤣", "😭", "😉", "🤔", "😴"]).map((sticker) => ({
    ...sticker,
    emoji: [sticker.label],
    status: "ready",
}));

const StickerPackEditorViewWrapperImpl = ({
    setName,
    changeIcon,
    resetIcon,
    addFiles,
    selectSticker,
    addEmoji,
    removeEmoji,
    moveSticker,
    removeSticker,
    deletePack,
    save,
    ...snapshot
}: StickerPackEditorViewProps): ReactNode => {
    const vm = useMockedViewModel(snapshot, {
        setName,
        changeIcon,
        resetIcon,
        addFiles,
        selectSticker,
        addEmoji,
        removeEmoji,
        moveSticker,
        removeSticker,
        deletePack,
        save,
    });
    // The 640px dialog's content, on its 24px edge
    return (
        <div style={{ width: 592, padding: 24, background: "var(--cpd-color-bg-canvas-default)" }}>
            <StickerPackEditorView vm={vm} />
        </div>
    );
};

const StickerPackEditorViewWrapper = withViewDocs(StickerPackEditorViewWrapperImpl, StickerPackEditorView);

const meta = {
    title: "Telement/Stickers/StickerPackEditorView",
    component: StickerPackEditorViewWrapper,
    tags: ["autodocs"],
    args: {
        name: "Work moods",
        iconSrc: emojiImage("😀"),
        hasOwnIcon: true,
        iconBusy: false,
        stickers: MOODS,
        maxEmoji: 20,
        recentEmoji: ["😂", "👍", "❤️"],
        canAdd: true,
        note: {
            text: "7 of 120 stickers. Drop images or animations here, or drag a sticker to move it.",
            kind: "default",
        },
        canDelete: true,
        canSave: true,
        busy: false,
        animation: "loop",
        setName: fn(),
        changeIcon: fn(),
        resetIcon: fn(),
        addFiles: fn(),
        selectSticker: fn(),
        addEmoji: fn(),
        removeEmoji: fn(),
        moveSticker: fn(),
        removeSticker: fn(),
        deletePack: fn(),
        save: fn(),
    },
} satisfies Meta<typeof StickerPackEditorViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One of the user's packs, with seven stickers. */
export const Default: Story = {};

/** A new pack: no name, icon or stickers yet. */
export const NewPack: Story = {
    args: {
        name: "",
        iconSrc: undefined,
        hasOwnIcon: false,
        stickers: [],
        canDelete: false,
        canSave: false,
        note: { text: "Add PNG, WebP, GIF, WebM or TGS files, or drop them here.", kind: "default" },
    },
};

/** A sticker's emoji popover, beside its tile. */
export const EmojiPopover: Story = {
    args: {
        stickers: MOODS.map((sticker) => (sticker.label === "😂" ? { ...sticker, emoji: ["😂", "🤣"] } : sticker)),
        selectedId: MOODS[1].id,
    },
};

/** The icon's menu, open: Change icon, and Use first sticker, which drops the pack's own icon. */
export const IconMenu: Story = {
    parameters: {
        a11y: {
            config: {
                // The open menu hides the editor under it from assistive technologies
                rules: [{ id: "aria-hidden-focus", enabled: false }],
            },
        },
    },
    play: async ({ canvas }) => {
        await userEvent.click(canvas.getByRole("button", { name: "Change the pack's icon" }));
    },
};

/** Images being uploaded, and one that couldn't become a sticker, whose tooltip gives the whole reason. */
export const Uploading: Story = {
    args: {
        stickers: [
            ...MOODS.slice(0, 3),
            { ...emojiStickers(["🐱"])[0], id: "new-0", emoji: [], status: "uploading", progress: 0.35 },
            { ...emojiStickers(["🐶"])[0], id: "new-1", emoji: [], status: "uploading", progress: 0.8 },
            {
                id: "new-2",
                src: "",
                label: "Sticker",
                emoji: [],
                status: "failed",
                error: "Unsupported file",
                errorDescription: "Not a PNG, WebP, GIF, WebM or TGS file",
            },
        ],
        canSave: false,
    },
};

/**
 * An imported Telegram set to review, opened at once: its stickers upload in their tiles, with their emoji already, a
 * video one shows its still (looping is off here), an animated one shows once converted, a note says how many the zip
 * held that couldn't be read, and there is no Delete pack.
 */
export const Imported: Story = {
    args: {
        name: "Ocean pals",
        iconSrc: emojiImage("🐙"),
        hasOwnIcon: true,
        notice: "2 stickers couldn't be read and were left out.",
        animation: "hover",
        stickers: [
            ...emojiStickers(["🐙", "🐳", "🐬", "🐠"]).map((sticker, index): StickerPackEditorSticker => ({
                ...sticker,
                id: `new-${index}`,
                emoji: [sticker.label],
                status: "ready",
            })),
            { ...ballVideoSticker("new-4", "🐡"), emoji: ["🐡"], status: "ready" },
            { ...ballVideoSticker("new-5", "🦀"), emoji: ["🦀"], status: "uploading", progress: 0.6 },
            { id: "new-6", src: "", label: "🦞", emoji: ["🦞"], status: "uploading", progress: 0 },
            ...emojiStickers(["🐟", "🦩"]).map((sticker, index): StickerPackEditorSticker => ({
                ...sticker,
                id: `new-${index + 7}`,
                emoji: [sticker.label],
                status: "uploading",
                progress: 0,
            })),
        ],
        canDelete: false,
        canSave: false,
        note: {
            text: "9 of 120 stickers. Drop images or animations here, or drag a sticker to move it.",
            kind: "default",
        },
    },
};

/** A sticker just added without emoji: it is marked, and Done stays off until it has one. */
export const NeedsEmoji: Story = {
    args: {
        stickers: [
            ...MOODS,
            {
                ...emojiStickers(["🦔"])[0],
                id: "new-0",
                label: "Sticker",
                emoji: [],
                status: "ready",
                needsEmoji: true,
            },
        ],
        canSave: false,
        note: { text: "Give every sticker an emoji to save the pack.", kind: "default" },
    },
};

/** A pack too large to save. */
export const TooLarge: Story = {
    args: {
        canSave: false,
        note: { text: "The pack is too large to save. Remove some stickers.", kind: "critical" },
    },
};

/** A pack holding the most stickers a pack may hold: the Add tile is off. */
export const Full: Story = {
    args: {
        canAdd: false,
        note: { text: "120 of 120 stickers: a pack holds no more.", kind: "default" },
    },
};
