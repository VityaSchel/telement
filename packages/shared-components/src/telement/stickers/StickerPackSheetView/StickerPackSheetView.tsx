/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useId, useState } from "react";
import classNames from "classnames";
import { Heading, InlineSpinner, Menu, MenuItem } from "@vector-im/compound-web";
import {
    CloseIcon,
    DeleteIcon,
    LinkIcon,
    LockIcon,
    OverflowHorizontalIcon,
    PublicIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";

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
    /** The pack's stickers, or the one sticker whose pack can't be shown, or none for a link to a pack that can't be. */
    stickers: StickerItem[];
    /**
     * Set for a sticker whose pack can't be shown, which the sheet shows large, with its emoji and why its pack isn't
     * there, and whether it is among the user's favorites. Without a sticker, as for a link to a pack that couldn't be
     * loaded, only why shows.
     */
    single?: {
        emoji: string;
        explanation: string;
        /** Absent when there is no sticker to add to the favorites. */
        favorite?: boolean;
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
    /** Whether the "…" menu offers to share the pack, one the user made that isn't shared. */
    canShare: boolean;
    /** Whether the "…" menu offers to copy a link to the pack, a shared one. */
    canCopyLink: boolean;
    /** Whether the "…" menu offers to stop sharing the pack, a shared one the user made. */
    canStopSharing: boolean;
    /** Whether the pack is being loaded, which shows a spinner in place of its stickers. */
    loading?: boolean;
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
    /** Shares the pack, once the user confirms that it and their Matrix ID become public. */
    sharePack: () => void;
    copyLink: () => void;
    stopSharing: () => void;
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
    const {
        title,
        stickers,
        single,
        action,
        note,
        canEdit,
        canDelete,
        canShare,
        canCopyLink,
        canStopSharing,
        canSend,
        busy,
        loading,
        animation,
    } = useViewModel(vm);
    const ownTitleId = useId();
    const titleId = givenTitleId ?? ownTitleId;
    const [menuOpen, setMenuOpen] = useState(false);
    const onSend = canSend ? vm.send : undefined;

    let body: JSX.Element;
    let footer: JSX.Element | null = null;
    if (loading) {
        body = (
            <div className={styles.loading}>
                <InlineSpinner aria-label={_t("common|loading")} />
            </div>
        );
    } else if (single) {
        body = (
            <div className={styles.single}>
                {stickers[0] && (
                    <div className={styles.singleSticker}>
                        <SheetSticker sticker={stickers[0]} animation={animation} onSend={onSend} />
                    </div>
                )}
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
        if (single.favorite !== undefined) {
            footer = (
                <div className={styles.footer}>
                    <button type="button" className={styles.textButton} onClick={vm.toggleFavorite}>
                        {single.favorite
                            ? _t("telement|stickers|remove_from_favorites")
                            : _t("telement|stickers|add_to_favorites")}
                    </button>
                </div>
            );
        }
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
                {canShare || canCopyLink || canStopSharing || canDelete ? (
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
                        {canShare && (
                            <MenuItem
                                Icon={PublicIcon}
                                label={_t("telement|stickers|share_pack")}
                                onSelect={vm.sharePack}
                                hideChevron
                            />
                        )}
                        {canCopyLink && (
                            <MenuItem
                                Icon={LinkIcon}
                                label={_t("telement|stickers|copy_link")}
                                onSelect={vm.copyLink}
                                hideChevron
                            />
                        )}
                        {canStopSharing && (
                            <MenuItem
                                Icon={LockIcon}
                                label={_t("telement|stickers|stop_sharing_pack")}
                                onSelect={vm.stopSharing}
                                hideChevron
                            />
                        )}
                        {canDelete && (
                            <MenuItem
                                Icon={DeleteIcon}
                                label={_t("telement|stickers|delete_pack")}
                                kind="critical"
                                onSelect={vm.deletePack}
                                hideChevron
                            />
                        )}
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
