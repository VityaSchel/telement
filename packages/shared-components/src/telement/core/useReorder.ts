/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type DragEvent, type KeyboardEvent, useCallback, useState } from "react";

/** The drag data type of an item being moved, so that other drags, such as files, are told apart. */
const REORDER_DATA_TYPE = "application/x-telement-reorder";

/** Where an item dragged over another would go: before it or after it. */
export type ReorderDropPosition = "before" | "after";

/** Options of {@link useReorder}. */
export interface ReorderOptions {
    /** The items' IDs, in their order. */
    ids: string[];
    /** Moves an item so that it ends up at `index` in the list. */
    onMove: (id: string, index: number) => void;
    /**
     * How many items a row holds: 1 for a list, where items move up and down, or a grid's columns, where they also
     * move sideways.
     * @default 1
     */
    columns?: number;
}

/** What {@link useReorder} adds to each item's element. */
export interface ReorderItemProps {
    "draggable": true;
    "onDragStart": (event: DragEvent<HTMLElement>) => void;
    "onDragOver": (event: DragEvent<HTMLElement>) => void;
    "onDragLeave": (event: DragEvent<HTMLElement>) => void;
    "onDrop": (event: DragEvent<HTMLElement>) => void;
    "onDragEnd": () => void;
    "onKeyDown": (event: KeyboardEvent<HTMLElement>) => void;
    "aria-keyshortcuts": string;
    /** Set while the item is being dragged. */
    "data-dragging"?: true;
    /** Set while another item is dragged over it, where that item would go. */
    "data-drop-position"?: ReorderDropPosition;
}

/**
 * Lets the user change the order of a list's or a grid's items: by dragging one onto another, which drops it before or
 * after that one by the half the pointer is over, or from the keyboard, with Alt and an arrow key moving the focused
 * item by one place (or by a row in a grid). Each item spreads the props {@link ReorderItemProps} gives it.
 *
 * @example
 * ```tsx
 * const { getItemProps } = useReorder({ ids, onMove: vm.movePack });
 * return ids.map((id) => <li key={id} {...getItemProps(id)}>…</li>);
 * ```
 */
export function useReorder({ ids, onMove, columns = 1 }: ReorderOptions): {
    getItemProps: (id: string) => ReorderItemProps;
    /** The item being dragged, if any. */
    draggingId?: string;
} {
    const [draggingId, setDraggingId] = useState<string>();
    const [drop, setDrop] = useState<{ id: string; position: ReorderDropPosition }>();

    const reset = useCallback((): void => {
        setDraggingId(undefined);
        setDrop(undefined);
    }, []);

    const getItemProps = (id: string): ReorderItemProps => {
        const index = ids.indexOf(id);
        const keys = columns > 1 ? ["Alt+ArrowLeft", "Alt+ArrowRight"] : [];
        return {
            "draggable": true,
            "onDragStart": (event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData(REORDER_DATA_TYPE, id);
                setDraggingId(id);
            },
            "onDragOver": (event) => {
                if (draggingId === undefined || !event.dataTransfer.types.includes(REORDER_DATA_TYPE)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                if (draggingId === id) {
                    setDrop(undefined);
                    return;
                }
                // The half of the item the pointer is over: sideways in a grid, up or down in a list
                const box = event.currentTarget.getBoundingClientRect();
                const after =
                    columns > 1 ? event.clientX > box.left + box.width / 2 : event.clientY > box.top + box.height / 2;
                const position = after ? "after" : "before";
                if (drop?.id !== id || drop.position !== position) setDrop({ id, position });
            },
            "onDragLeave": (event) => {
                if (drop?.id === id && !event.currentTarget.contains(event.relatedTarget as Node | null)) {
                    setDrop(undefined);
                }
            },
            "onDrop": (event) => {
                if (draggingId === undefined || !event.dataTransfer.types.includes(REORDER_DATA_TYPE)) return;
                event.preventDefault();
                const from = ids.indexOf(draggingId);
                if (from >= 0 && draggingId !== id) {
                    const before = drop?.id === id && drop.position === "after" ? index + 1 : index;
                    onMove(draggingId, before > from ? before - 1 : before);
                }
                reset();
            },
            "onDragEnd": reset,
            "onKeyDown": (event) => {
                if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                const step = {
                    ArrowUp: -columns,
                    ArrowDown: columns,
                    ArrowLeft: columns > 1 ? -1 : 0,
                    ArrowRight: columns > 1 ? 1 : 0,
                }[event.key];
                if (!step) return;
                event.preventDefault();
                const to = Math.min(ids.length - 1, Math.max(0, index + step));
                if (to !== index) onMove(id, to);
            },
            "aria-keyshortcuts": ["Alt+ArrowUp", "Alt+ArrowDown", ...keys].join(" "),
            ...(draggingId === id ? { "data-dragging": true as const } : {}),
            ...(drop?.id === id ? { "data-drop-position": drop.position } : {}),
        };
    };

    return { getItemProps, draggingId };
}
