/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useId, useState } from "react";
import classNames from "classnames";
import { Heading, Menu, MenuItem } from "@vector-im/compound-web";
import { CloseIcon, DeleteIcon, OverflowHorizontalIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { type ViewModel, useViewModel } from "../../../core/viewmodel";
import { _t } from "../../../core/i18n/i18n";
import { type StickerAnimation, StickerImage, type StickerItem } from "../StickerImage";
import styles from "./StickerPackSheetView.module.css";

/**
 * What the sheet's main button does, as what the pack is to the user says.
 */
export type StickerPackSheetAction =
    /** Copy the pack into the user's own packs. */
    | "add"
    /** Take the pack out of the user's packs: delete their copy, or disable a pack another client enabled. */
    | "remove"
    /** Copy the legacy personal pack of older apps into Telement's packs. */
    | "move";

export interface StickerPackSheetViewSnapshot {
    /** The pack's name, or "Sticker" for a sticker whose pack can't be shown. */
    title: string;
    /** The pack's stickers, or the one sticker whose pack can't be shown. */
    stickers: StickerItem[];
    /**
     * Set for a sticker whose pack can't be shown, which the sheet shows large, with its emoji and why its pack isn't
     * there, and whether it is among the user's favorites.
     */
    single?: {
        emoji: string;
        explanation: string;
        favorite: boolean;
        /** A link to the pack elsewhere, such as on Telegram for a sticker bridged from there. */
        link?: string;
    };
    /** The main button at the bottom, if the pack has one. */
    action?: { kind: StickerPackSheetAction; label: string };
    /** A line above the main button, such as what adding a copy means. */
    note?: string;
    /** Whether the user may edit the pack, one they made. */
    canEdit: boolean;
    /** Whether the user may delete the pack, one they made, from the "…" menu. */
    canDelete: boolean;
    /** Whether clicking a sticker sends it to the chat the sheet was opened from. */
    canSend: boolean;
    /** Whether the main button's work is under way. */
    busy: boolean;
    animation: StickerAnimation;
}

export interface StickerPackSheetViewActions {
    close: () => void;
    /** Sends a sticker to the chat, which closes the sheet. */
    send: (stickerId: string) => void;
    /** Runs the main button's {@link StickerPackSheetViewSnapshot.action}. */
    runAction: () => void;
    editPack: () => void;
    deletePack: () => void;
    /** Adds the one sticker of {@link StickerPackSheetViewSnapshot.single} to the favorites, or removes it. */
    toggleFavorite: () => void;
}

export type StickerPackSheetViewModel = ViewModel<StickerPackSheetViewSnapshot, StickerPackSheetViewActions>;

interface StickerPackSheetViewProps {
    vm: StickerPackSheetViewModel;
    /** The ID of the title, which names the dialog the sheet is in. */
    titleId?: string;
}

interface SheetStickerProps {
    sticker: StickerItem;
    animation: StickerAnimation;
    onSend?: (stickerId: string) => void;
}

/** A sticker of the pack: a button that sends it, or only the image when it can't be sent from here. */
function SheetSticker({ sticker, animation, onSend }: Readonly<SheetStickerProps>): JSX.Element {
    const [active, setActive] = useState(false);
    const image = <StickerImage sticker={sticker} animation={animation} active={active} className={styles.image} />;
    if (!onSend) {
        return (
            <div
                className={styles.sticker}
                role="img"
                aria-label={sticker.label}
                onMouseEnter={() => setActive(true)}
                onMouseLeave={() => setActive(false)}
            >
                {image}
            </div>
        );
    }
    return (
        <button
            type="button"
            className={classNames(styles.sticker, styles.sendable)}
            aria-label={sticker.label}
            onClick={() => onSend(sticker.id)}
            onMouseEnter={() => setActive(true)}
            onMouseLeave={() => setActive(false)}
            onFocus={() => setActive(true)}
            onBlur={() => setActive(false)}
        >
            {image}
        </button>
    );
}

/**
 * A sticker pack's preview, as Telegram's sheet: × at the start of its header, the pack's name in the middle and a
 * "…" menu at the end, the pack's stickers in five columns, and at the bottom what the user can do with the pack: add
 * it as an accent pill, remove it as red text, or, for a pack they made, edit it. Clicking a sticker sends it to the
 * chat. A sticker whose pack can't be shown is shown alone, large, with its emoji, why, and Add to favorites.
 */
export function StickerPackSheetView({ vm, titleId: givenTitleId }: Readonly<StickerPackSheetViewProps>): JSX.Element {
    const { title, stickers, single, action, note, canEdit, canDelete, canSend, busy, animation } = useViewModel(vm);
    const ownTitleId = useId();
    const titleId = givenTitleId ?? ownTitleId;
    const [menuOpen, setMenuOpen] = useState(false);
    const onSend = canSend ? vm.send : undefined;

    let body: JSX.Element;
    let footer: JSX.Element | null = null;
    if (single) {
        body = (
            <div className={styles.single}>
                <div className={styles.singleSticker}>
                    <SheetSticker sticker={stickers[0]} animation={animation} onSend={onSend} />
                </div>
                {single.emoji && (
                    <span className={styles.singleEmoji} aria-hidden>
                        {single.emoji}
                    </span>
                )}
                <p className={styles.explanation}>{single.explanation}</p>
                {single.link && (
                    <a className={styles.textButton} href={single.link} target="_blank" rel="noreferrer noopener">
                        {_t("telement|stickers|open_pack_elsewhere")}
                    </a>
                )}
            </div>
        );
        footer = (
            <div className={styles.footer}>
                <button type="button" className={styles.textButton} onClick={vm.toggleFavorite}>
                    {single.favorite
                        ? _t("telement|stickers|remove_from_favorites")
                        : _t("telement|stickers|add_to_favorites")}
                </button>
            </div>
        );
    } else {
        body = (
            <div className={styles.grid}>
                {stickers.map((sticker) => (
                    <SheetSticker key={sticker.id} sticker={sticker} animation={animation} onSend={onSend} />
                ))}
            </div>
        );
        if (action || canEdit) {
            footer = (
                <div className={styles.footer}>
                    {note && <p className={styles.note}>{note}</p>}
                    {action && (
                        <button
                            type="button"
                            className={classNames({
                                [styles.pill]: action.kind !== "remove",
                                [styles.textButton]: action.kind === "remove",
                                [styles.critical]: action.kind === "remove",
                            })}
                            onClick={vm.runAction}
                            disabled={busy}
                            aria-busy={busy}
                        >
                            {action.label}
                        </button>
                    )}
                    {!action && canEdit && (
                        <button type="button" className={styles.textButton} onClick={vm.editPack}>
                            {_t("telement|stickers|edit_pack")}
                        </button>
                    )}
                </div>
            );
        }
    }

    return (
        <div className={styles.sheet}>
            <div className={styles.header}>
                <button
                    type="button"
                    className={styles.headerButton}
                    aria-label={_t("action|close")}
                    onClick={vm.close}
                >
                    <CloseIcon aria-hidden />
                </button>
                <Heading as="h2" id={titleId} className={styles.title}>
                    {title}
                </Heading>
                {canDelete ? (
                    <Menu
                        open={menuOpen}
                        onOpenChange={setMenuOpen}
                        title={_t("telement|stickers|pack_options")}
                        showTitle={false}
                        align="end"
                        trigger={
                            <button
                                type="button"
                                className={styles.headerButton}
                                aria-label={_t("telement|stickers|pack_options")}
                            >
                                <OverflowHorizontalIcon aria-hidden />
                            </button>
                        }
                    >
                        <MenuItem
                            Icon={DeleteIcon}
                            label={_t("telement|stickers|delete_pack")}
                            kind="critical"
                            onSelect={vm.deletePack}
                            hideChevron
                        />
                    </Menu>
                ) : (
                    <span className={styles.headerSpacer} />
                )}
            </div>
            {body}
            {footer}
        </div>
    );
}
