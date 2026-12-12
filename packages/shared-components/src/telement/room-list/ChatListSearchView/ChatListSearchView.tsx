/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode, useEffect, useRef } from "react";
import classNames from "classnames";
import { InlineSpinner } from "@vector-im/compound-web";

import { type ViewModel, useViewModel } from "../../../core/viewmodel";
import { _t } from "../../../core/i18n/i18n";
import styles from "./ChatListSearchView.module.css";

/** What a result is, which decides what selecting it does. */
export type ChatListSearchItemKind = "chat" | "person" | "publicRoom" | "message";

/** One result of the chat list's search. */
export interface ChatListSearchItem {
    /** Unique among the results, and the id of its row, for the field's `aria-activedescendant`. */
    id: string;
    kind: ChatListSearchItemKind;
    /** The chat's, person's or room's name; for a message, its chat's. */
    title: string;
    /** A second line: a person's Matrix ID, a public room's members, a message's sender and text. */
    subtitle?: string;
    /** For a message, when it was sent, as it should show. */
    date?: string;
}

export interface ChatListSearchViewSnapshot {
    /** What the field holds, trimmed; empty before the user types. */
    query: string;
    /** Before typing: the chats opened last, as a strip of avatars. */
    recentChats: ChatListSearchItem[];
    /** Before typing: what the user picked from earlier searches, newest first. */
    recentSearches: ChatListSearchItem[];
    /** The user's own chats and direct chats that match. */
    chats: ChatListSearchItem[];
    /** People of the server's directory and public rooms that match, which aren't among {@link chats}. */
    global: ChatListSearchItem[];
    /** Whether {@link global} has more than it shows, which Show more reveals. */
    globalMore: boolean;
    globalLoading: boolean;
    /** Messages of all chats that match, newest first. */
    messages: ChatListSearchItem[];
    messagesLoading: boolean;
    /** Whether older messages match too, which load as the list scrolls to its end. */
    messagesMore: boolean;
    /** Why some messages can't be found, such as encrypted ones in a browser. */
    messagesNotice?: string;
    /** The result the arrow keys reached, which Enter selects. */
    activeId?: string;
}

export interface ChatListSearchViewActions {
    /** Opens what a result stands for. */
    select: (id: string) => void;
    /** Shows every result of {@link ChatListSearchViewSnapshot.global}. */
    showMoreGlobal: () => void;
    /** Loads older matching messages. */
    loadMoreMessages: () => void;
    /** Forgets the recent searches. */
    clearRecentSearches: () => void;
}

export type ChatListSearchViewModel = ViewModel<ChatListSearchViewSnapshot, ChatListSearchViewActions>;

export interface ChatListSearchViewProps {
    vm: ChatListSearchViewModel;
    /** Draws a result's avatar at the size asked for. */
    renderAvatar: (item: ChatListSearchItem, size: string) => ReactNode;
    /** The id of the list, which the search field controls. */
    id: string;
}

/** A result's row, which the arrow keys can reach. */
function Row({
    item,
    active,
    vm,
    renderAvatar,
}: Readonly<{
    item: ChatListSearchItem;
    active: boolean;
    vm: ChatListSearchViewModel;
    renderAvatar: ChatListSearchViewProps["renderAvatar"];
}>): JSX.Element {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (active) ref.current?.scrollIntoView({ block: "nearest" });
    }, [active]);
    return (
        // The field keeps the focus and points at the active row, as a combobox does, so the keyboard reaches the rows
        // through the field rather than through the rows themselves
        // oxlint-disable-next-line jsx-a11y/click-events-have-key-events
        <div
            ref={ref}
            id={item.id}
            role="option"
            tabIndex={-1}
            aria-selected={active}
            className={classNames(styles.row, { [styles.active]: active })}
            onClick={() => vm.select(item.id)}
            // Keep the focus in the field, so that typing goes on
            onMouseDown={(event) => event.preventDefault()}
        >
            <span className={styles.avatar}>{renderAvatar(item, "42px")}</span>
            <span className={styles.text}>
                <span className={styles.titleLine}>
                    <span className={styles.title}>{item.title}</span>
                    {item.date && <span className={styles.date}>{item.date}</span>}
                </span>
                {item.subtitle && <span className={styles.subtitle}>{item.subtitle}</span>}
            </span>
        </div>
    );
}

/** A heading with its link, then its results as a listbox, then what follows them, such as a spinner. */
function Section({
    id,
    title,
    action,
    options,
    children,
}: Readonly<{
    id: string;
    title: string;
    action?: ReactNode;
    options: ReactNode[];
    children?: ReactNode;
}>): JSX.Element {
    return (
        <div className={styles.section}>
            <div className={styles.heading}>
                <span id={id}>{title}</span>
                {action}
            </div>
            {options.length > 0 && (
                <div role="listbox" aria-labelledby={id}>
                    {options}
                </div>
            )}
            {children}
        </div>
    );
}

/**
 * The chat list's search results, as Telegram for macOS shows them in place of the chat list while its search field
 * is active. Before anything is typed: the chats opened last, as a strip of avatars, then the recent searches with
 * Clear. While typing: the user's chats that match, then people and public rooms of the server (five, with Show more),
 * then messages of all chats, which load further as the list scrolls to its end. The search field keeps the focus;
 * the arrow keys move through the rows, the options of the sections' listboxes, which sit in a region the field
 * controls.
 */
export function ChatListSearchView({ vm, renderAvatar, id }: Readonly<ChatListSearchViewProps>): JSX.Element {
    const snapshot = useViewModel(vm);
    const { query, activeId } = snapshot;
    const sentinel = useRef<HTMLDivElement>(null);

    // Older messages load once the end of the list comes into view
    useEffect(() => {
        const target = sentinel.current;
        if (!target || !snapshot.messagesMore || snapshot.messagesLoading) return;
        const observer = new IntersectionObserver((entries) => {
            if (entries.some((entry) => entry.isIntersecting)) vm.loadMoreMessages();
        });
        observer.observe(target);
        return () => observer.disconnect();
    }, [vm, snapshot.messagesMore, snapshot.messagesLoading, snapshot.messages.length]);

    const rows = (items: ChatListSearchItem[]): ReactNode[] =>
        items.map((item) => (
            <Row key={item.id} item={item} active={item.id === activeId} vm={vm} renderAvatar={renderAvatar} />
        ));

    let body: ReactNode;
    if (!query) {
        const { recentChats, recentSearches } = snapshot;
        body = (
            <>
                {recentChats.length > 0 && (
                    <div
                        className={styles.strip}
                        role="listbox"
                        aria-orientation="horizontal"
                        aria-label={_t("telement|chat_search|recent_chats")}
                    >
                        {recentChats.map((item) => (
                            // Reached from the field, as the rows are
                            // oxlint-disable-next-line jsx-a11y/click-events-have-key-events
                            <div
                                key={item.id}
                                id={item.id}
                                role="option"
                                tabIndex={-1}
                                aria-selected={item.id === activeId}
                                className={classNames(styles.peer, { [styles.active]: item.id === activeId })}
                                onClick={() => vm.select(item.id)}
                                onMouseDown={(event) => event.preventDefault()}
                            >
                                {renderAvatar(item, "52px")}
                                <span className={styles.peerName}>{item.title}</span>
                            </div>
                        ))}
                    </div>
                )}
                {recentSearches.length > 0 && (
                    <Section
                        id={`${id}-recent`}
                        title={_t("telement|chat_search|recent")}
                        action={
                            <button
                                type="button"
                                className={styles.headingButton}
                                onClick={vm.clearRecentSearches}
                                onMouseDown={(event) => event.preventDefault()}
                            >
                                {_t("action|clear")}
                            </button>
                        }
                        options={rows(recentSearches)}
                    />
                )}
                {recentChats.length === 0 && recentSearches.length === 0 && (
                    <p className={styles.empty}>{_t("telement|chat_search|hint")}</p>
                )}
            </>
        );
    } else {
        const { chats, global, globalMore, globalLoading, messages, messagesLoading, messagesNotice } = snapshot;
        const nothing = !chats.length && !global.length && !messages.length && !globalLoading && !messagesLoading;
        body = (
            <>
                {nothing && <p className={styles.empty}>{_t("telement|chat_search|no_results")}</p>}
                {chats.length > 0 && (
                    <Section id={`${id}-chats`} title={_t("telement|chat_search|chats")} options={rows(chats)} />
                )}
                {(global.length > 0 || globalLoading) && (
                    <Section
                        id={`${id}-global`}
                        title={_t("telement|chat_search|global")}
                        action={
                            globalMore && (
                                <button
                                    type="button"
                                    className={styles.headingButton}
                                    onClick={vm.showMoreGlobal}
                                    onMouseDown={(event) => event.preventDefault()}
                                >
                                    {_t("telement|chat_search|show_more")}
                                </button>
                            )
                        }
                        options={rows(global)}
                    >
                        {globalLoading && global.length === 0 && <Loading />}
                    </Section>
                )}
                {(messages.length > 0 || messagesLoading || messagesNotice) && (
                    <Section id={`${id}-messages`} title={_t("telement|chat_search|messages")} options={rows(messages)}>
                        {messagesLoading && <Loading />}
                        {messagesNotice && <p className={styles.notice}>{messagesNotice}</p>}
                        <div ref={sentinel} aria-hidden="true" />
                    </Section>
                )}
            </>
        );
    }

    return (
        <div id={id} role="region" aria-label={_t("telement|chat_search|results")} className={styles.view}>
            {body}
        </div>
    );
}

function Loading(): JSX.Element {
    return (
        <div className={styles.loading}>
            <InlineSpinner aria-label={_t("common|loading")} role="progressbar" />
        </div>
    );
}
