/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CloseIcon, DeleteIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { _t } from "../../../core/i18n/i18n";
import { EmojiPicker } from "../../../core/EmojiPicker";
import { StickerImage } from "../StickerImage";
import type { MediaAnimation } from "../../core/MediaAnimation";
import type { StickerPackEditorSticker } from "./StickerPackEditorView";
import styles from "./StickerPackEditorView.module.css";

/** How far the popover keeps from the sticker it belongs to and from the window's edges. */
const GAP = 8;

interface StickerEmojiPopoverProps {
    sticker: StickerPackEditorSticker;
    /** The tile of the sticker, which the popover opens beside. */
    anchor: HTMLElement;
    maxEmoji: number;
    recentEmoji: string[];
    animation: MediaAnimation;
    onAddEmoji: (emoji: string) => void;
    onRemoveEmoji: (emoji: string) => void;
    onDelete: () => void;
    onClose: () => void;
}

/**
 * The popover of a sticker in the pack editor, beside its tile: the sticker, its emoji as chips that can be removed,
 * how many it has of the most it may have, and the emoji picker, where clicking an emoji adds it or, if the sticker has
 * it, removes it. It floats over the dialog, so it opens in a portal, which the dialog's focus lock still counts as
 * inside. Escape or a click outside it closes it.
 */
export function StickerEmojiPopover({
    sticker,
    anchor,
    maxEmoji,
    recentEmoji,
    animation,
    onAddEmoji,
    onRemoveEmoji,
    onDelete,
    onClose,
}: Readonly<StickerEmojiPopoverProps>): JSX.Element {
    const ref = useRef<HTMLDivElement>(null);
    const [position, setPosition] = useState<{ left: number; top: number }>();
    const selected = useMemo(() => new Set(sticker.emoji), [sticker.emoji]);
    const full = sticker.emoji.length >= maxEmoji;

    // Beside the tile, after it when the window has room, else before it, and within the window as its chips wrap
    useLayoutEffect(() => {
        const popover = ref.current;
        if (!popover) return;
        const place = (): void => {
            const tile = anchor.getBoundingClientRect();
            const { offsetWidth: width, offsetHeight: height } = popover;
            const after = tile.right + GAP;
            const left = after + width <= window.innerWidth - GAP ? after : tile.left - GAP - width;
            setPosition({
                left: Math.max(GAP, left),
                top: Math.max(GAP, Math.min(tile.top, window.innerHeight - GAP - height)),
            });
        };
        place();
        const resizeObserver = new ResizeObserver(place);
        resizeObserver.observe(popover);
        window.addEventListener("resize", place);
        window.addEventListener("scroll", place, true);
        return () => {
            resizeObserver.disconnect();
            window.removeEventListener("resize", place);
            window.removeEventListener("scroll", place, true);
        };
    }, [anchor]);

    // A click outside closes it, unless it is on a sticker's tile, which opens that sticker's popover instead
    useEffect(() => {
        const onPointerDown = (event: PointerEvent): void => {
            const target = event.target as Element | null;
            if (ref.current?.contains(target) || target?.closest("[data-sticker-tile]")) return;
            onClose();
        };
        document.addEventListener("pointerdown", onPointerDown, true);
        return () => document.removeEventListener("pointerdown", onPointerDown, true);
    }, [onClose]);

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
        if (event.key !== "Escape") return;
        // Only the popover closes: the dialog leaves keys alone that something inside already acted on
        event.preventDefault();
        event.stopPropagation();
        onClose();
        anchor.focus();
    };

    const onChoose = (emoji: string): boolean => {
        if (selected.has(emoji)) onRemoveEmoji(emoji);
        else onAddEmoji(emoji);
        return false;
    };

    return createPortal(
        <div
            ref={ref}
            className={styles.popover}
            role="dialog"
            aria-label={_t("telement|stickers|sticker_emoji")}
            style={position ?? { left: 0, top: 0, opacity: 0 }}
            onKeyDown={onKeyDown}
        >
            <div className={styles.popoverHeader}>
                {sticker.src ? (
                    <StickerImage sticker={sticker} animation={animation} className={styles.popoverSticker} />
                ) : (
                    // An animation still being converted
                    <span className={styles.popoverSticker} />
                )}
                <div className={styles.popoverEmoji}>
                    {sticker.emoji.length > 0 && (
                        <ul className={styles.chips}>
                            {sticker.emoji.map((emoji) => (
                                <li key={emoji} className={styles.chip}>
                                    <span className={styles.chipEmoji}>{emoji}</span>
                                    <button
                                        type="button"
                                        className={styles.chipRemove}
                                        aria-label={_t("telement|stickers|remove_emoji", { emoji })}
                                        onClick={() => onRemoveEmoji(emoji)}
                                    >
                                        <CloseIcon aria-hidden />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    <p className={styles.emojiCount}>
                        {sticker.emoji.length > 0
                            ? _t("telement|stickers|emoji_count", { number: sticker.emoji.length, max: maxEmoji })
                            : _t("telement|stickers|emoji_none", { max: maxEmoji })}
                    </p>
                </div>
                <button
                    type="button"
                    className={styles.popoverDelete}
                    aria-label={_t("telement|stickers|delete_sticker")}
                    onClick={onDelete}
                >
                    <DeleteIcon aria-hidden />
                </button>
            </div>
            <EmojiPicker
                selectedEmojis={selected}
                onChoose={onChoose}
                onFinished={() => {}}
                isEmojiDisabled={(emoji) => full && !selected.has(emoji)}
                recentEmojis={recentEmoji}
                showQuickReactions={false}
                autoFocus
            />
        </div>,
        document.body,
    );
}
