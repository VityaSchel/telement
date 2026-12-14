/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type MouseEventHandler } from "react";

import { _t } from "../../../core/i18n/i18n";
import { Avatar } from "../../core/Avatar";
import styles from "./ViewerSender.module.css";

export interface ViewerSenderProps {
    senderName: string;
    senderId: string;
    senderAvatarUrl?: string;
    /** Whether the avatar is a button that opens the sender's profile. */
    canViewSender: boolean;
    /** When the media was sent, as it should show, if known. */
    dateLabel?: string;
    /** The link to the message, which the date is. */
    dateHref?: string;
    onSenderClick: () => void;
    onDateClick: MouseEventHandler<HTMLAnchorElement>;
}

/**
 * Who sent what a media viewer shows, at the start of its top bar: their avatar, a button to their profile where it can
 * open, then their name over when they sent it, which links to the message.
 */
export function ViewerSender({
    senderName,
    senderId,
    senderAvatarUrl,
    canViewSender,
    dateLabel,
    dateHref,
    onSenderClick,
    onDateClick,
}: Readonly<ViewerSenderProps>): JSX.Element {
    const avatar = (
        <Avatar className={styles.avatar} id={senderId} name={senderName} src={senderAvatarUrl} size="32px" />
    );
    return (
        <>
            {canViewSender ? (
                <button
                    type="button"
                    className={styles.avatarButton}
                    aria-label={_t("telement|media|view_profile")}
                    onClick={onSenderClick}
                >
                    {avatar}
                </button>
            ) : (
                avatar
            )}
            <div className={styles.senderText}>
                <span className={styles.senderName}>{senderName}</span>
                {dateLabel && (
                    // A kind, as Compound's links carry, keeps the app's link color off the date's own
                    <a className={styles.date} data-kind="primary" href={dateHref} onClick={onDateClick}>
                        {dateLabel}
                    </a>
                )}
            </div>
        </>
    );
}
