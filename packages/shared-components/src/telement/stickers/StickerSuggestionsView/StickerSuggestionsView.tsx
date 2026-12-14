/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, {
    type JSX,
    type KeyboardEvent,
    type MouseEvent,
    type Ref,
    useEffect,
    useImperativeHandle,
    useRef,
    useState,
} from "react";
import classNames from "classnames";

import { type ViewModel, useViewModel } from "../../../core/viewmodel";
import { _t } from "../../../core/i18n/i18n";
import { AutoHideScrollbar } from "../../../core/utils/Scrollbar";
import { StickerImage, type StickerItem } from "../StickerImage";
import type { MediaAnimation } from "../../core/MediaAnimation";
import styles from "./StickerSuggestionsView.module.css";

export interface StickerSuggestionsViewSnapshot {
    /** The stickers carrying the emoji of the message being written, the best matches first. None hides the panel. */
    stickers: StickerItem[];
    /** The sticker the arrow keys picked, which Enter sends; none while the user types. */
    selectedId: string | null;
    animation: MediaAnimation;
}

export interface StickerSuggestionsViewActions {
    /** Picks the sticker Enter sends, or none to go back to typing. */
    select: (stickerId: string | null) => void;
    /** Sends a sticker in place of the message's emoji. */
    send: (stickerId: string) => void;
    /** Hides the panel until the message changes. */
    dismiss: () => void;
}

export type StickerSuggestionsViewModel = ViewModel<StickerSuggestionsViewSnapshot, StickerSuggestionsViewActions>;

/**
 * A key typed in the composer's text field, as much of it as the panel looks at. A DOM `KeyboardEvent` is one.
 */
export interface StickerSuggestionsKey {
    key: string;
    shiftKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    metaKey: boolean;
    /** Whether an input method is composing text, whose keys are its own. */
    isComposing?: boolean;
}

/**
 * What the composer asks of the panel: the focus stays in its text field, so the keys typed there go to the panel
 * first.
 */
export interface StickerSuggestionsHandle {
    /**
     * Acts on a key typed in the composer and tells whether the panel took it, in which case the composer leaves it
     * alone. The arrow keys pick a sticker, Enter sends the picked one and Escape hides the panel.
     */
    handleKeyDown: (event: StickerSuggestionsKey) => boolean;
}

interface StickerSuggestionsViewProps {
    vm: StickerSuggestionsViewModel;
    ref?: Ref<StickerSuggestionsHandle>;
}

/** How many stickers a row holds: those level with the first one. */
function columnsOf(grid: HTMLElement | null): number {
    const cells = grid ? Array.from(grid.children) : [];
    const top = cells[0]?.getBoundingClientRect().top;
    return Math.max(1, cells.filter((cell) => cell.getBoundingClientRect().top === top).length);
}

/**
 * The sticker an arrow key picks, as in Telegram: up from the text field picks the first sticker of the row next to
 * it, down picks the very first one; once one is picked, up and down move a row and left and right one sticker. Down
 * from the last row goes back to typing. Without a picked sticker, left and right move the caret: `undefined`.
 */
function arrowTarget(key: string, selected: number, count: number, columns: number): number | null | undefined {
    const lastRow = Math.floor((count - 1) / columns);
    const row = Math.floor(selected / columns);
    switch (key) {
        case "ArrowUp":
            if (selected < 0) return lastRow * columns;
            return row > 0 ? selected - columns : selected;
        case "ArrowDown":
            if (selected < 0) return 0;
            return row < lastRow ? Math.min(selected + columns, count - 1) : null;
        case "ArrowLeft":
            return selected < 0 ? undefined : Math.max(selected - 1, 0);
        case "ArrowRight":
            return selected < 0 ? undefined : Math.min(selected + 1, count - 1);
        default:
            return undefined;
    }
}

/** The panel takes no focus, so that the user keeps typing where they were. */
function keepComposerFocus(event: MouseEvent): void {
    event.preventDefault();
}

interface SuggestionProps {
    sticker: StickerItem;
    selected: boolean;
    animation: MediaAnimation;
    onSend: (stickerId: string) => void;
}

/** A suggested sticker: sends on click, and plays while hovered or picked when looping is off. */
const Suggestion = React.memo(function Suggestion({
    sticker,
    selected,
    animation,
    onSend,
}: SuggestionProps): JSX.Element {
    const [hovered, setHovered] = useState(false);
    const onKeyDown = (event: KeyboardEvent): void => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onSend(sticker.id);
    };
    return (
        <div
            role="option"
            aria-selected={selected}
            aria-label={sticker.label}
            // Reachable by assistive technologies, while the keys typed in the composer pick stickers for everyone else
            tabIndex={-1}
            className={classNames(styles.suggestion, { [styles.selected]: selected })}
            onClick={() => onSend(sticker.id)}
            onKeyDown={onKeyDown}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
        >
            <StickerImage
                sticker={sticker}
                animation={animation}
                active={hovered || selected}
                className={styles.image}
            />
        </div>
    );
});

/**
 * Telegram's stickers suggested while typing: when the message is emoji alone, the user's stickers carrying them,
 * in a panel docked above the composer across its width, in rows of cells of at least 80px. The panel scrolls within
 * the height it is given. Clicking a sticker sends it; the keys typed in the composer reach the panel through the
 * {@link StickerSuggestionsHandle} it gives `ref`.
 */
export function StickerSuggestionsView({ vm, ref }: Readonly<StickerSuggestionsViewProps>): JSX.Element | null {
    const { stickers, selectedId, animation } = useViewModel(vm);
    const gridRef = useRef<HTMLDivElement>(null);

    useImperativeHandle(
        ref,
        () => ({
            handleKeyDown: (event: StickerSuggestionsKey): boolean => {
                if (stickers.length === 0 || event.isComposing) return false;
                if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return false;
                const selected = stickers.findIndex((sticker) => sticker.id === selectedId);
                if (event.key === "Escape") {
                    vm.dismiss();
                    return true;
                }
                if (event.key === "Enter") {
                    if (selected < 0) return false;
                    vm.send(stickers[selected].id);
                    return true;
                }
                const target = arrowTarget(event.key, selected, stickers.length, columnsOf(gridRef.current));
                if (target === undefined) return false;
                vm.select(target === null ? null : stickers[target].id);
                return true;
            },
        }),
        [stickers, selectedId, vm],
    );

    // The picked sticker stays in view as the arrows move through rows the panel has to scroll to
    useEffect(() => {
        if (selectedId === null) return;
        gridRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
    }, [selectedId]);

    if (stickers.length === 0) return null;
    return (
        <AutoHideScrollbar className={styles.panel} onMouseDown={keepComposerFocus}>
            <div ref={gridRef} role="listbox" aria-label={_t("telement|stickers|suggestions")} className={styles.grid}>
                {stickers.map((sticker) => (
                    <Suggestion
                        key={sticker.id}
                        sticker={sticker}
                        selected={sticker.id === selectedId}
                        animation={animation}
                        onSend={vm.send}
                    />
                ))}
            </div>
        </AutoHideScrollbar>
    );
}
