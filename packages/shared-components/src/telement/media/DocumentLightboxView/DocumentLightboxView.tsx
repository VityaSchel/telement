/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, {
    type JSX,
    type KeyboardEvent,
    type MouseEventHandler,
    type PropsWithChildren,
    useId,
    useRef,
} from "react";
import classNames from "classnames";
import {
    CloseIcon,
    DownloadIcon,
    OverflowHorizontalIcon,
    ZoomInIcon,
    ZoomOutIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";
import { IconButton } from "@vector-im/compound-web";

import { _t } from "../../../core/i18n/i18n";
import { type ViewModel, useViewModel } from "../../../core/viewmodel";
import { Avatar } from "../../core/Avatar";
import styles from "./DocumentLightboxView.module.css";

export interface DocumentLightboxViewSnapshot {
    /**
     * Display name of the message's sender. Absent for a file that comes from a module rather than a message, which
     * shows no sender.
     */
    senderName?: string;
    /**
     * Matrix ID of the message's sender, which picks the avatar's fallback color.
     */
    senderId?: string;
    /**
     * Whether the sender's avatar opens their profile.
     */
    canViewSender: boolean;
    /**
     * Address of the sender's avatar.
     */
    senderAvatarUrl?: string;
    /**
     * When the message was sent, such as "Thu, Nov 12, 2026, 10:42 AM".
     */
    dateLabel?: string;
    /**
     * Link to the message, opened by the date.
     */
    dateHref?: string;
    /**
     * The file's name, with its size when known, such as "report.pdf (1.2 MB)". It also names the viewer.
     */
    title: string;
    /**
     * How many pages the document has. The page field shows while it is above 0, which it is for a laid out PDF.
     */
    pageCount: number;
    /**
     * The page at the top of the view.
     */
    currentPage: number;
    /**
     * The page field's value, which differs from the current page while the user types another.
     */
    pageInput: string;
    /**
     * Whether the document can be zoomed, which shows the zoom buttons.
     */
    canZoom: boolean;
    /**
     * Whether the user may save the file.
     */
    canSave: boolean;
    /**
     * Whether the file is being saved.
     */
    saving: boolean;
    /**
     * Whether the file comes from a message, whose options menu the viewer offers.
     */
    hasOptions: boolean;
    /**
     * Whether the message's options menu is open.
     */
    optionsOpen: boolean;
    /**
     * Whether the app uses a high contrast theme. The viewer is always dark.
     */
    highContrast: boolean;
}

export interface DocumentLightboxViewActions {
    /** Closes the viewer. */
    onClose: () => void;
    /** Asks where to save the file and saves it there. */
    onSaveClick: () => void;
    /** Opens the message's options menu, the one the picture viewer has, next to the given button. */
    onOptionsClick: (button: HTMLElement) => void;
    /** Shows the sender's profile. */
    onSenderClick: () => void;
    /** Shows the message in its room. */
    onDateClick: MouseEventHandler<HTMLAnchorElement>;
    /** Zooms the document in a step. */
    zoomIn: () => void;
    /** Zooms the document out a step. */
    zoomOut: () => void;
    /** Called with each value typed into the page field. */
    onPageInputChange: (value: string) => void;
    /** Called when the page field loses focus, which goes to the page typed into it. */
    onPageInputBlur: () => void;
    /** Called when Escape abandons the page typed into the page field. */
    onPageInputCancel: () => void;
    /** Called when Enter submits the page field, which goes to the page typed into it. */
    onPageSubmit: () => void;
}

export type DocumentLightboxViewModel = ViewModel<DocumentLightboxViewSnapshot, DocumentLightboxViewActions>;

interface DocumentLightboxViewProps {
    /**
     * View model providing render state and actions.
     */
    vm: DocumentLightboxViewModel;
    /**
     * Optional host CSS class.
     */
    className?: string;
}

/**
 * A full-window document viewer, opened from a PDF or Markdown file: the picture viewer's top bar, with the sender
 * and date, the file's name and size, the page field and zoom buttons of a PDF, "Save as…", the message's options and
 * close, over `children`, the document itself, which fills the rest of the window.
 *
 * Keyboard: Escape closes the viewer, or first abandons a page typed into the page field, and Ctrl+S or Cmd+S saves
 * the file, as in the picture viewer.
 */
export function DocumentLightboxView({
    vm,
    className,
    children,
}: Readonly<PropsWithChildren<DocumentLightboxViewProps>>): JSX.Element {
    const {
        senderName,
        senderId,
        canViewSender,
        senderAvatarUrl,
        dateLabel,
        dateHref,
        title,
        pageCount,
        currentPage,
        pageInput,
        canZoom,
        canSave,
        saving,
        hasOptions,
        optionsOpen,
        highContrast,
    } = useViewModel(vm);
    const titleId = useId();
    const pageInputRef = useRef<HTMLInputElement>(null);
    const isEditingPage = pageInput !== String(currentPage);

    // Escape is handled before it reaches the focused control, whose tooltip would otherwise take it, except while
    // the page field holds a page the user hasn't gone to yet.
    const onKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>): void => {
        if (event.key !== "Escape") return;
        if (isEditingPage && event.target === pageInputRef.current) return;
        vm.onClose();
        event.preventDefault();
        event.stopPropagation();
    };

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
        if (event.altKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
        // The browser's own Save Page would save the app instead
        event.preventDefault();
        if (canSave && !saving) vm.onSaveClick();
    };

    const onPageInputKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        vm.onPageInputCancel();
    };

    const avatar = senderName ? (
        <Avatar className={styles.avatar} id={senderId ?? ""} name={senderName} src={senderAvatarUrl} size="32px" />
    ) : null;

    return (
        <div
            className={classNames(highContrast ? "cpd-theme-dark-hc" : "cpd-theme-dark", styles.root, className)}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            // Clicking where no control is focuses the viewer, not the page, so Escape still reaches it
            tabIndex={-1}
            onKeyDownCapture={onKeyDownCapture}
            onKeyDown={onKeyDown}
        >
            <div className={styles.topBar}>
                {/* Kept without a sender too, so that the title stays in the middle */}
                <div className={styles.sender}>
                    {avatar &&
                        (canViewSender ? (
                            <button
                                type="button"
                                className={styles.avatarButton}
                                aria-label={_t("telement|video_lightbox|view_profile")}
                                onClick={vm.onSenderClick}
                            >
                                {avatar}
                            </button>
                        ) : (
                            avatar
                        ))}
                    {senderName && (
                        <div className={styles.senderText}>
                            <span className={styles.senderName}>{senderName}</span>
                            {dateLabel && (
                                // A kind, as Compound's links carry, keeps the app's link color off the date's own
                                <a className={styles.date} data-kind="primary" href={dateHref} onClick={vm.onDateClick}>
                                    {dateLabel}
                                </a>
                            )}
                        </div>
                    )}
                </div>
                <div className={styles.title} id={titleId}>
                    {title}
                </div>
                <div className={styles.toolbar}>
                    {pageCount > 0 && (
                        <form
                            onSubmit={(event) => {
                                event.preventDefault();
                                vm.onPageSubmit();
                            }}
                        >
                            {/* A fieldset carries the implicit `group` role. */}
                            <fieldset
                                className={styles.pageField}
                                aria-label={_t("pdf_viewer|page_label", { page: currentPage, total: pageCount })}
                            >
                                <input
                                    ref={pageInputRef}
                                    aria-label={_t("pdf_viewer|page_number")}
                                    className={styles.pageInput}
                                    data-testid="pdf-page-input"
                                    inputMode="numeric"
                                    value={pageInput}
                                    onChange={(event) => vm.onPageInputChange(event.target.value)}
                                    onBlur={vm.onPageInputBlur}
                                    onKeyDown={onPageInputKeyDown}
                                />
                                <span aria-hidden="true" className={styles.pageSeparator}>
                                    |
                                </span>
                                <span className={styles.pageTotal} data-testid="pdf-page-total">
                                    {pageCount}
                                </span>
                            </fieldset>
                        </form>
                    )}
                    {canZoom && (
                        <>
                            <IconButton
                                className={styles.iconButton}
                                size="36px"
                                aria-label={_t("pdf_viewer|zoom_out")}
                                tooltip={_t("pdf_viewer|zoom_out")}
                                tooltipPlacement="bottom"
                                onClick={vm.zoomOut}
                            >
                                <ZoomOutIcon />
                            </IconButton>
                            <IconButton
                                className={styles.iconButton}
                                size="36px"
                                aria-label={_t("pdf_viewer|zoom_in")}
                                tooltip={_t("pdf_viewer|zoom_in")}
                                tooltipPlacement="bottom"
                                onClick={vm.zoomIn}
                            >
                                <ZoomInIcon />
                            </IconButton>
                        </>
                    )}
                    {canSave && (
                        <IconButton
                            className={styles.iconButton}
                            size="36px"
                            aria-label={_t("telement|media|save_as")}
                            tooltip={_t("telement|media|save_as")}
                            tooltipPlacement="bottom"
                            disabled={saving}
                            onClick={vm.onSaveClick}
                        >
                            <DownloadIcon />
                        </IconButton>
                    )}
                    {hasOptions && (
                        <IconButton
                            className={classNames(styles.iconButton, styles.optionsButton)}
                            size="36px"
                            aria-label={_t("common|options")}
                            aria-haspopup="menu"
                            aria-expanded={optionsOpen}
                            tooltip={_t("common|options")}
                            tooltipPlacement="bottom"
                            onClick={(event) => vm.onOptionsClick(event.currentTarget)}
                        >
                            <OverflowHorizontalIcon />
                        </IconButton>
                    )}
                    <IconButton
                        className={styles.iconButton}
                        size="36px"
                        aria-label={_t("action|close")}
                        tooltip={_t("action|close")}
                        tooltipPlacement="bottom"
                        onClick={vm.onClose}
                    >
                        <CloseIcon />
                    </IconButton>
                </div>
            </div>
            <div className={styles.stage}>{children}</div>
        </div>
    );
}
