/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useId, useRef } from "react";
import classNames from "classnames";
import { DownloadIcon, PlusIcon, StickerIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { type ViewModel, useViewModel } from "../../../core/viewmodel";
import { _t } from "../../../core/i18n/i18n";
import { ActionRowView } from "../../settings/ActionRowView";
import { ExternalLink } from "../../core/ExternalLink";
import { useReorder } from "../../core/useReorder";
import rowStyles from "../../settings/SettingsRow.module.css";
import styles from "./StickerPackListView.module.css";

/**
 * What a pack's button at the end of its row does, which also says how it is drawn: Delete in red, the others in the
 * accent.
 */
export type StickerPackListAction =
    /** Delete a pack the user made, after asking. */
    | "delete"
    /** Take a pack someone else made out of the user's packs. */
    | "remove"
    /** Edit a room's pack. */
    | "edit"
    /** Add a copy of a room's pack to the user's packs. */
    | "add"
    /** Copy the legacy personal pack of older apps into Telement's packs. */
    | "move";

/** A pack in the list. */
export interface StickerPackListItem {
    id: string;
    name: string;
    /** The second line, such as how many stickers the pack has and where it came from. */
    description: string;
    /** The pack's icon; absent for a pack that can't be read. */
    iconSrc?: string;
    /** Whether the icon is a room's avatar, drawn round as avatars are. */
    iconRound?: boolean;
    /** Whether clicking the row opens the pack. */
    openable: boolean;
    /** Whether the pack can be dragged to another place. */
    movable: boolean;
    action?: { kind: StickerPackListAction; label: string };
}

export interface StickerPackListViewSnapshot {
    /** The label of the row at the top that creates a pack, if the user may create one here. */
    createLabel?: string;
    /**
     * The username of the Telegram bot that sends a sticker set as a zip, which adds an Import from Telegram row under
     * the Create a pack row, saying to send it a sticker; absent where packs aren't imported, as in a room's settings.
     */
    importBot?: string;
    /**
     * Whether an "Import from your Telegram account" row shows above the bot's row, in the desktop app that can sign in
     * to Telegram.
     */
    accountImport?: boolean;
    packs: StickerPackListItem[];
    /** What the card says when there are no packs and no Create a pack row. */
    emptyText?: string;
    /** The pack whose action is under way, whose button is off meanwhile. */
    busyId?: string;
}

export interface StickerPackListViewActions {
    createPack: () => void;
    /** Imports the zip the Telegram bot sent, picked from the bot's row. */
    importZip?: (file: File) => void;
    /** Opens the Import from Telegram dialog, from the Import from your Telegram account row. */
    importFromAccount?: () => void;
    openPack: (id: string) => void;
    /** Runs a pack's {@link StickerPackListItem.action}. */
    runAction: (id: string) => void;
    /** Moves a pack so that it ends up at `index` among the packs that can move. */
    movePack: (id: string, index: number) => void;
}

export type StickerPackListViewModel = ViewModel<StickerPackListViewSnapshot, StickerPackListViewActions>;

interface StickerPackListViewProps {
    vm: StickerPackListViewModel;
}

interface ImportRowProps {
    bot: string;
    onImport: (file: File) => void;
}

/**
 * The Import from your Telegram account row: its label in the accent, as the Create a pack row's, over a line saying it
 * signs in to import the sticker sets and saved GIFs. The label is the button that opens the dialog.
 */
function AccountImportRow({ onImport }: Readonly<{ onImport: () => void }>): JSX.Element {
    const descriptionId = useId();
    return (
        <div className={classNames(rowStyles.row, rowStyles.twoLine, styles.importRow)} data-settings-row="">
            <DownloadIcon className={styles.importIcon} aria-hidden />
            <span className={rowStyles.text}>
                <button
                    type="button"
                    className={classNames(rowStyles.label, styles.importButton)}
                    aria-describedby={descriptionId}
                    onClick={onImport}
                >
                    {_t("telement|stickers|import_from_account")}
                </button>
                <span id={descriptionId} className={classNames(rowStyles.description, styles.importDescription)}>
                    {_t("telement|stickers|import_from_account_description")}
                </span>
            </span>
        </div>
    );
}

/**
 * The bot's row, "Import a zip from @bot": its label in the accent, as the Create a pack row's, over a line saying to
 * send a sticker to the bot, whose name links to the bot in Telegram, underlined with the external icon as every link
 * that leaves the app. The label is the button that picks the zip, and the whole row takes its clicks but for the
 * link's.
 */
function ImportRow({ bot, onImport }: Readonly<ImportRowProps>): JSX.Element {
    const input = useRef<HTMLInputElement>(null);
    const descriptionId = useId();
    return (
        <div className={classNames(rowStyles.row, rowStyles.twoLine, styles.importRow)} data-settings-row="">
            <DownloadIcon className={styles.importIcon} aria-hidden />
            <span className={rowStyles.text}>
                <button
                    type="button"
                    className={classNames(rowStyles.label, styles.importButton)}
                    aria-describedby={descriptionId}
                    onClick={() => input.current?.click()}
                >
                    {_t("telement|stickers|import_zip_from_bot", { bot })}
                </button>
                <span id={descriptionId} className={classNames(rowStyles.description, styles.importDescription)}>
                    {_t(
                        "telement|stickers|import_from_telegram_description",
                        { bot },
                        {
                            a: (username) => (
                                <ExternalLink
                                    className={styles.botLink}
                                    href={`https://t.me/${encodeURIComponent(bot)}`}
                                >
                                    {username}
                                </ExternalLink>
                            ),
                        },
                    )}
                </span>
            </span>
            <input
                ref={input}
                type="file"
                accept=".zip,application/zip"
                hidden
                onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    if (file) onImport(file);
                    event.currentTarget.value = "";
                }}
            />
        </div>
    );
}

/**
 * A list of sticker packs on a settings card, as Telegram lists its sticker sets: an optional "Create a pack" row in
 * the accent at the top, and optional "Import from your Telegram account" and "Import a zip from @bot" rows under it, then each pack as a 52px row with its 36px icon, its name and a second line, which opens the
 * pack, and a text button at its end (Delete in red, Remove, Edit or Add in the accent). Packs that can move are
 * dragged to another place, or moved with Alt and the up and down arrow keys.
 */
export function StickerPackListView({ vm }: Readonly<StickerPackListViewProps>): JSX.Element {
    const { createLabel, importBot, accountImport, packs, emptyText, busyId } = useViewModel(vm);
    const movable = packs.filter((pack) => pack.movable).map((pack) => pack.id);
    const { getItemProps } = useReorder({ ids: movable, onMove: vm.movePack });

    return (
        <div className={rowStyles.list} data-settings-row="">
            {createLabel && (
                <ActionRowView Icon={PlusIcon} onClick={vm.createPack}>
                    {createLabel}
                </ActionRowView>
            )}
            {accountImport && vm.importFromAccount && <AccountImportRow onImport={vm.importFromAccount} />}
            {importBot && vm.importZip && <ImportRow bot={importBot} onImport={vm.importZip} />}
            {packs.length === 0 && !createLabel && emptyText && (
                <p className={classNames(rowStyles.row, styles.empty)}>{emptyText}</p>
            )}
            {packs.length > 0 && (
                <ul className={styles.packs} aria-label={_t("telement|stickers|packs")}>
                    {packs.map((pack) => {
                        const icon = pack.iconSrc ? (
                            <img
                                className={classNames(styles.icon, { [styles.round]: pack.iconRound })}
                                src={pack.iconSrc}
                                alt=""
                                draggable={false}
                            />
                        ) : (
                            <StickerIcon className={classNames(styles.icon, styles.placeholder)} aria-hidden />
                        );
                        const text = (
                            <span className={rowStyles.text}>
                                <span className={classNames(rowStyles.label, styles.name)}>{pack.name}</span>
                                <span className={classNames(rowStyles.description, styles.description)}>
                                    {pack.description}
                                </span>
                            </span>
                        );
                        return (
                            <li
                                key={pack.id}
                                className={classNames(rowStyles.row, rowStyles.twoLine, styles.pack, {
                                    [rowStyles.interactive]: pack.openable,
                                })}
                                data-settings-row=""
                                {...(pack.movable ? getItemProps(pack.id) : {})}
                            >
                                {pack.openable ? (
                                    <button type="button" className={styles.open} onClick={() => vm.openPack(pack.id)}>
                                        {icon}
                                        {text}
                                    </button>
                                ) : (
                                    <span className={styles.open}>
                                        {icon}
                                        {text}
                                    </span>
                                )}
                                {pack.action && (
                                    <button
                                        type="button"
                                        className={classNames(styles.action, {
                                            [styles.critical]: pack.action.kind === "delete",
                                        })}
                                        disabled={busyId === pack.id}
                                        aria-label={`${pack.action.label} ${pack.name}`}
                                        onClick={() => vm.runAction(pack.id)}
                                    >
                                        {pack.action.label}
                                    </button>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
