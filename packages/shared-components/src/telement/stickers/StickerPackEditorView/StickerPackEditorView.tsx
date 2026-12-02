/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, {
    type DragEvent,
    type JSX,
    type KeyboardEvent,
    useCallback,
    useId,
    useLayoutEffect,
    useRef,
    useState,
} from "react";
import classNames from "classnames";
import { Menu, MenuItem, Tooltip } from "@vector-im/compound-web";
import {
    CloseIcon,
    EditIcon,
    ErrorSolidIcon,
    ImageIcon,
    InfoIcon,
    PlusIcon,
    StickerIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";

import { type ViewModel, useViewModel } from "../../../core/viewmodel";
import { _t } from "../../../core/i18n/i18n";
import { DialogFooterButton, DialogFooterView } from "../../core/DialogFooterView";
import { useReorder } from "../../core/useReorder";
import { type StickerAnimation, StickerImage, type StickerItem } from "../StickerImage";
import { StickerEmojiPopover } from "./StickerEmojiPopover";
import styles from "./StickerPackEditorView.module.css";

/** The image types a sticker or a pack's icon can be made from. */
/** What a pack's icon is made from: an image. */
const ICON_TYPES = "image/png,image/webp,image/gif";
/** What stickers are made from: an image, a WebM video, or a Telegram animation (TGS), which browsers know by name. */
const STICKER_TYPES = "image/png,image/webp,image/gif,video/webm,.webm,.tgs";
/** How many tiles a row of the grid holds. */
const COLUMNS = 5;

/**
 * A sticker in the pack editor: one the pack has, or one being added, which shows how far its upload got or why it
 * failed.
 */
export interface StickerPackEditorSticker extends StickerItem {
    /** Its emoji, the first shown in the tile's corner. */
    emoji: string[];
    /** Whether it is in the pack, still uploading, or couldn't be added. */
    status: "ready" | "uploading" | "failed";
    /** How much of an upload is done, from 0 to 1. */
    progress?: number;
    /** Why a sticker couldn't be added, as its tile says it. */
    error?: string;
    /** The whole reason when `error` is a short form of it, shown in the tile's tooltip and read as its description. */
    errorDescription?: string;
    /** Whether it has no emoji yet, which the pack needs before it can be saved: its tile is marked in red. */
    needsEmoji?: boolean;
}

/** A line under the grid: how many stickers the pack has, or how close it is to what a pack can hold. */
export interface StickerPackEditorNote {
    text: string;
    /** In secondary text, or in red when the pack can't be saved as it is, being too large. */
    kind: "default" | "critical";
}

export interface StickerPackEditorViewSnapshot {
    name: string;
    /** The pack's icon, else its first sticker; absent for a pack without either. */
    iconSrc?: string;
    /** Whether the pack has an icon of its own, which Use first sticker drops. */
    hasOwnIcon: boolean;
    /** Whether a new icon is being made or uploaded. */
    iconBusy: boolean;
    /** The pack's stickers, in order. */
    stickers: StickerPackEditorSticker[];
    /** The sticker whose emoji popover is open. */
    selectedId?: string;
    /** A note above the stickers, such as which ones an import left out. */
    notice?: string;
    /** The most emoji a sticker may have. */
    maxEmoji: number;
    /** The emoji the user used last, offered first in the popover's picker. */
    recentEmoji: string[];
    /** Whether more stickers may be added, below the most a pack holds. */
    canAdd: boolean;
    note: StickerPackEditorNote;
    /** Whether the pack exists already, and so has Delete pack; an imported one to review has none. */
    canDelete: boolean;
    /**
     * Whether Done may save: nothing uploads, and the pack has a name, every sticker an emoji, and fits in what a pack
     * holds.
     */
    canSave: boolean;
    /** Whether Done's save or Delete pack is under way. */
    busy: boolean;
    animation: StickerAnimation;
}

export interface StickerPackEditorViewActions {
    setName: (name: string) => void;
    /** Makes an image the pack's icon. */
    changeIcon: (file: File) => void;
    /** Drops the pack's own icon, so that it shows its first sticker. */
    resetIcon: () => void;
    /** Adds images as stickers, at the end of the pack. */
    addFiles: (files: File[]) => void;
    /** Opens a sticker's emoji popover, or closes it. */
    selectSticker: (id: string | undefined) => void;
    addEmoji: (id: string, emoji: string) => void;
    removeEmoji: (id: string, emoji: string) => void;
    /** Moves a sticker so that it ends up at `index` among the stickers. */
    moveSticker: (id: string, index: number) => void;
    /** Takes a sticker out of the pack, or drops one that couldn't be added. */
    removeSticker: (id: string) => void;
    deletePack: () => void;
    /** Saves the changes and closes the editor. */
    save: () => void;
}

export type StickerPackEditorViewModel = ViewModel<StickerPackEditorViewSnapshot, StickerPackEditorViewActions>;

interface StickerPackEditorViewProps {
    vm: StickerPackEditorViewModel;
}

function hasFiles(event: DragEvent): boolean {
    return event.dataTransfer.types.includes("Files");
}

interface EditorTileProps {
    sticker: StickerPackEditorSticker;
    selected: boolean;
    animation: StickerAnimation;
    vm: StickerPackEditorViewModel;
    reorderProps: ReturnType<ReturnType<typeof useReorder>["getItemProps"]>;
    onArrowKey: (event: KeyboardEvent<HTMLElement>) => void;
    /** The element saying that a sticker needs an emoji, which describes a tile marked for it. */
    needsEmojiId: string;
}

/**
 * A sticker's tile: the sticker with its first emoji in the corner, or a red mark there and a red border while it has
 * none, which opens its emoji popover.
 */
function EditorTile({
    sticker,
    selected,
    animation,
    vm,
    reorderProps,
    onArrowKey,
    needsEmojiId,
}: Readonly<EditorTileProps>): JSX.Element {
    const [active, setActive] = useState(false);
    const errorDescriptionId = useId();
    if (sticker.status === "failed") {
        // Remove is the tile's only control, so it carries the whole reason for keyboard and screen reader users
        const failedTile = (
            <div className={classNames(styles.tile, styles.failed)} data-sticker-tile={sticker.id}>
                <ErrorSolidIcon className={styles.failedIcon} aria-hidden />
                <span className={styles.failedText}>{sticker.error}</span>
                <button
                    type="button"
                    className={styles.failedRemove}
                    aria-label={_t("action|remove")}
                    aria-describedby={sticker.errorDescription ? errorDescriptionId : undefined}
                    onClick={() => vm.removeSticker(sticker.id)}
                >
                    <CloseIcon aria-hidden />
                </button>
                {sticker.errorDescription && (
                    <span id={errorDescriptionId} hidden>
                        {sticker.errorDescription}
                    </span>
                )}
            </div>
        );
        return sticker.errorDescription ? (
            <Tooltip description={sticker.errorDescription}>{failedTile}</Tooltip>
        ) : (
            failedTile
        );
    }
    const uploading = sticker.status === "uploading";
    return (
        <button
            type="button"
            className={classNames(styles.tile, {
                [styles.needsEmoji]: sticker.needsEmoji,
                [styles.selected]: selected,
            })}
            data-sticker-tile={sticker.id}
            aria-label={sticker.label}
            aria-describedby={sticker.needsEmoji ? needsEmojiId : undefined}
            aria-haspopup="dialog"
            aria-expanded={selected}
            aria-busy={uploading || undefined}
            onClick={() => vm.selectSticker(selected ? undefined : sticker.id)}
            onMouseEnter={() => setActive(true)}
            onMouseLeave={() => setActive(false)}
            onFocus={() => setActive(true)}
            onBlur={() => setActive(false)}
            {...reorderProps}
            onKeyDown={(event) => {
                reorderProps.onKeyDown(event);
                if (!event.defaultPrevented) onArrowKey(event);
            }}
        >
            {/* An animation shows once it is converted */}
            {sticker.src && (
                <StickerImage sticker={sticker} animation={animation} active={active} className={styles.tileImage} />
            )}
            {uploading && (
                <span
                    className={styles.progress}
                    role="progressbar"
                    aria-label={_t("telement|stickers|uploading")}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round((sticker.progress ?? 0) * 100)}
                    style={{ "--progress": sticker.progress ?? 0 } as React.CSSProperties}
                />
            )}
            {sticker.needsEmoji ? (
                <span className={styles.badge} aria-hidden>
                    <ErrorSolidIcon className={styles.needsEmojiIcon} />
                </span>
            ) : (
                sticker.emoji[0] && (
                    <span className={styles.badge} aria-hidden>
                        {sticker.emoji[0]}
                    </span>
                )
            )}
        </button>
    );
}

/**
 * The sticker pack editor, in a 640px dialog: the pack's 64px icon, whose menu changes it or goes back to the first
 * sticker, beside its name; an optional note in the Stickers tab's notice style; a grid of five stickers a row, after an Add tile that, like the whole grid, also takes
 * images dropped on it; a line saying how many stickers the pack has, or how close it is to what a pack can hold; and
 * Delete pack and Done at the bottom. Each tile shows its sticker's first emoji in its corner, or a red mark and border
 * while it has none, and a click opens a popover with the sticker's emoji and the emoji picker. Stickers move by
 * dragging, or with Alt and the arrow keys.
 */
export function StickerPackEditorView({ vm }: Readonly<StickerPackEditorViewProps>): JSX.Element {
    const {
        name,
        iconSrc,
        hasOwnIcon,
        iconBusy,
        stickers,
        selectedId,
        notice,
        maxEmoji,
        recentEmoji,
        canAdd,
        note,
        canDelete,
        canSave,
        busy,
        animation,
    } = useViewModel(vm);
    const nameId = useId();
    const needsEmojiId = useId();
    const iconInput = useRef<HTMLInputElement>(null);
    const stickerInput = useRef<HTMLInputElement>(null);
    const grid = useRef<HTMLUListElement>(null);
    const [filesOver, setFilesOver] = useState(false);
    const [iconMenuOpen, setIconMenuOpen] = useState(false);

    const ids = stickers.map((sticker) => sticker.id);
    const { getItemProps } = useReorder({ ids, onMove: vm.moveSticker, columns: COLUMNS });
    const selected = stickers.find((sticker) => sticker.id === selectedId);

    // The selected sticker's tile, which its popover opens beside once the tile is on the page
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    useLayoutEffect(() => {
        const tile = selectedId
            ? grid.current?.querySelector<HTMLElement>(`[data-sticker-tile="${CSS.escape(selectedId)}"]`)
            : null;
        setAnchor(tile ?? null);
    }, [selectedId, stickers]);

    // Arrow keys move the focus between tiles, a row at a time up and down; the Add tile comes first
    const onArrowKey = (event: KeyboardEvent<HTMLElement>): void => {
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLUMNS, ArrowDown: COLUMNS }[event.key];
        if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
        const tiles = [...(grid.current?.querySelectorAll<HTMLElement>("[data-editor-cell]") ?? [])];
        const index = tiles.findIndex((tile) => tile.contains(event.currentTarget));
        const next = tiles[index + step];
        if (index < 0 || !next) return;
        event.preventDefault();
        (next.querySelector<HTMLElement>("button") ?? next).focus();
    };

    const onDragOver = (event: DragEvent<HTMLElement>): void => {
        if (!hasFiles(event) || !canAdd) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setFilesOver(true);
    };
    const onDragLeave = (event: DragEvent<HTMLElement>): void => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFilesOver(false);
    };
    const onDrop = (event: DragEvent<HTMLElement>): void => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setFilesOver(false);
        if (canAdd) vm.addFiles([...event.dataTransfer.files]);
    };

    const closePopover = useCallback(() => vm.selectSticker(undefined), [vm]);

    // Escape on a tile closes its popover first, as in the popover, rather than the dialog
    const onGridKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
        if (event.key !== "Escape" || selectedId === undefined) return;
        event.preventDefault();
        event.stopPropagation();
        closePopover();
    };

    return (
        <div className={styles.editor}>
            <div className={styles.header}>
                <Menu
                    open={iconMenuOpen}
                    onOpenChange={setIconMenuOpen}
                    title={_t("telement|stickers|change_pack_icon")}
                    showTitle={false}
                    align="start"
                    trigger={
                        <button
                            type="button"
                            className={styles.icon}
                            aria-label={_t("telement|stickers|change_pack_icon")}
                            aria-busy={iconBusy || undefined}
                        >
                            {iconSrc ? (
                                <img className={styles.iconImage} src={iconSrc} alt="" draggable={false} />
                            ) : (
                                <StickerIcon className={styles.iconPlaceholder} aria-hidden />
                            )}
                            <span className={styles.iconBadge} aria-hidden>
                                <EditIcon />
                            </span>
                        </button>
                    }
                >
                    <MenuItem
                        Icon={ImageIcon}
                        label={_t("telement|stickers|change_icon")}
                        onSelect={() => iconInput.current?.click()}
                        hideChevron
                    />
                    <MenuItem
                        Icon={StickerIcon}
                        label={_t("telement|stickers|use_first_sticker")}
                        onSelect={vm.resetIcon}
                        disabled={!hasOwnIcon || iconBusy}
                        hideChevron
                    />
                </Menu>
                <input
                    ref={iconInput}
                    type="file"
                    accept={ICON_TYPES}
                    hidden
                    onChange={(event) => {
                        const file = event.currentTarget.files?.[0];
                        if (file) vm.changeIcon(file);
                        event.currentTarget.value = "";
                    }}
                />
                <div className={styles.field}>
                    <input
                        id={nameId}
                        className={styles.fieldInput}
                        value={name}
                        maxLength={64}
                        placeholder=" "
                        autoComplete="off"
                        onChange={(event) => vm.setName(event.currentTarget.value)}
                    />
                    <label htmlFor={nameId} className={styles.fieldLabel}>
                        {_t("telement|stickers|pack_name")}
                    </label>
                </div>
            </div>
            {notice && (
                <p className={styles.notice} role="note">
                    <InfoIcon className={styles.noticeIcon} aria-hidden />
                    {notice}
                </p>
            )}
            <ul
                ref={grid}
                className={styles.grid}
                aria-label={_t("telement|stickers|title")}
                onKeyDown={onGridKeyDown}
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
            >
                <li data-editor-cell="">
                    <button
                        type="button"
                        className={classNames(styles.tile, styles.add, { [styles.filesOver]: filesOver })}
                        disabled={!canAdd}
                        onClick={() => stickerInput.current?.click()}
                        onKeyDown={onArrowKey}
                    >
                        <PlusIcon className={styles.addIcon} aria-hidden />
                        {_t("telement|stickers|add_stickers")}
                    </button>
                    <input
                        ref={stickerInput}
                        type="file"
                        accept={STICKER_TYPES}
                        multiple
                        hidden
                        onChange={(event) => {
                            const files = [...(event.currentTarget.files ?? [])];
                            if (files.length > 0) vm.addFiles(files);
                            event.currentTarget.value = "";
                        }}
                    />
                </li>
                {stickers.map((sticker) => (
                    <li key={sticker.id} data-editor-cell="">
                        <EditorTile
                            sticker={sticker}
                            selected={sticker.id === selectedId}
                            animation={animation}
                            vm={vm}
                            reorderProps={getItemProps(sticker.id)}
                            onArrowKey={onArrowKey}
                            needsEmojiId={needsEmojiId}
                        />
                    </li>
                ))}
            </ul>
            <p className={classNames(styles.note, styles[note.kind])} aria-live="polite">
                {note.text}
            </p>
            <span id={needsEmojiId} hidden>
                {_t("telement|stickers|sticker_needs_emoji")}
            </span>
            <DialogFooterView
                className={styles.footer}
                start={
                    canDelete && (
                        <DialogFooterButton destructive disabled={busy} onClick={vm.deletePack}>
                            {_t("telement|stickers|delete_pack")}
                        </DialogFooterButton>
                    )
                }
            >
                <DialogFooterButton disabled={!canSave || busy} aria-busy={busy || undefined} onClick={vm.save}>
                    {_t("action|done")}
                </DialogFooterButton>
            </DialogFooterView>
            {selected && anchor && (
                <StickerEmojiPopover
                    key={selected.id}
                    sticker={selected}
                    anchor={anchor}
                    maxEmoji={maxEmoji}
                    recentEmoji={recentEmoji}
                    animation={animation}
                    onAddEmoji={(emoji) => vm.addEmoji(selected.id, emoji)}
                    onRemoveEmoji={(emoji) => vm.removeEmoji(selected.id, emoji)}
                    onDelete={() => vm.removeSticker(selected.id)}
                    onClose={closePopover}
                />
            )}
        </div>
    );
}
