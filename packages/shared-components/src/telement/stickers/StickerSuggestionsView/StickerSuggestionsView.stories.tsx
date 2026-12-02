/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type KeyboardEvent, type ReactNode, useRef, useState } from "react";
import { expect, fn, userEvent, waitFor } from "storybook/test";

import type { Meta, StoryObj } from "@storybook/react-vite";
import {
    StickerSuggestionsView,
    type StickerSuggestionsHandle,
    type StickerSuggestionsViewActions,
    type StickerSuggestionsViewSnapshot,
} from "./StickerSuggestionsView";
import { useMockedViewModel } from "../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../.storybook/withViewDocs";
import { ballVideoSticker, emojiStickers } from "../stickers-mock";

type StickerSuggestionsViewProps = StickerSuggestionsViewSnapshot & StickerSuggestionsViewActions;

const LAUGHING = emojiStickers(["😂", "🤣", "😹", "😭", "🙈", "🤪"]);

/**
 * The panel over a stand-in for the composer's text field, which hands it the keys typed there, as the composer does.
 * Picking, sending and dismissing work as they would in the app.
 */
const StickerSuggestionsViewWrapperImpl = ({
    select,
    send,
    dismiss,
    stickers,
    selectedId: initialSelectedId,
    animation,
}: StickerSuggestionsViewProps): ReactNode => {
    const [selectedId, setSelectedId] = useState(initialSelectedId);
    const [dismissed, setDismissed] = useState(false);
    const handle = useRef<StickerSuggestionsHandle>(null);
    const vm = useMockedViewModel(
        { stickers: dismissed ? [] : stickers, selectedId, animation },
        {
            select: (stickerId: string | null) => {
                setSelectedId(stickerId);
                select(stickerId);
            },
            send,
            dismiss: () => {
                setDismissed(true);
                dismiss();
            },
        },
    );
    const onKeyDown = (event: KeyboardEvent): void => {
        if (handle.current?.handleKeyDown(event.nativeEvent)) event.preventDefault();
    };
    return (
        <div style={{ width: 560, display: "flex", flexDirection: "column" }}>
            <div style={{ maxHeight: 200, display: "flex", flexDirection: "column" }}>
                <StickerSuggestionsView vm={vm} ref={handle} />
            </div>
            <input
                aria-label="Message"
                defaultValue="😂"
                onKeyDown={onKeyDown}
                style={{ font: "inherit", padding: 12, border: "1px solid var(--cpd-color-separator-primary)" }}
            />
        </div>
    );
};

const StickerSuggestionsViewWrapper = withViewDocs(StickerSuggestionsViewWrapperImpl, StickerSuggestionsView);

const meta = {
    title: "Telement/Stickers/StickerSuggestionsView",
    component: StickerSuggestionsViewWrapper,
    tags: ["autodocs"],
    args: {
        stickers: LAUGHING,
        selectedId: null,
        animation: "loop",
        select: fn(),
        send: fn(),
        dismiss: fn(),
    },
} satisfies Meta<typeof StickerSuggestionsViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The stickers carrying 😂, typed alone in the composer. */
export const Default: Story = {};

/** The first sticker picked with the arrow keys, which Enter sends. */
export const Selected: Story = {
    args: { selectedId: LAUGHING[0].id },
};

/** More matches than fit the height the panel is given: it scrolls. */
export const ManyRows: Story = {
    args: {
        stickers: emojiStickers(["😂🤣😹😭🙈🤪😆😅😁😄🥲😝", "🫠🙃😜😛🤭😸😺😻😼🙀😿😾"].flatMap((row) => [...row])),
    },
};

/**
 * Keys typed in the text field: up picks the first sticker of the row next to it, right the next one, Enter sends the
 * picked sticker and Escape hides the panel.
 */
export const Keys: Story = {
    play: async ({ args, canvas }) => {
        const field = canvas.getByRole("textbox", { name: "Message" });
        await userEvent.click(field);
        await userEvent.keyboard("{ArrowUp}");
        await waitFor(() =>
            expect(canvas.getByRole("option", { name: "😂" })).toHaveAttribute("aria-selected", "true"),
        );
        await userEvent.keyboard("{ArrowRight}");
        await waitFor(() =>
            expect(canvas.getByRole("option", { name: "🤣" })).toHaveAttribute("aria-selected", "true"),
        );
        await userEvent.keyboard("{Enter}");
        await expect(args.send).toHaveBeenCalledWith(LAUGHING[1].id);
        await userEvent.keyboard("{Escape}");
        await waitFor(() => expect(canvas.queryByRole("listbox")).not.toBeInTheDocument());
        await expect(field).toHaveFocus();
    },
};

/** Video stickers among the suggestions, showing their still until hovered with looping off, as here. */
export const VideoStickers: Story = {
    args: {
        animation: "hover",
        stickers: [ballVideoSticker("ball-1", "😂"), ballVideoSticker("ball-2", "😂"), ...LAUGHING.slice(0, 3)],
    },
};
