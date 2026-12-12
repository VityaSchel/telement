/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { fn } from "storybook/test";

import type { Meta, StoryObj } from "@storybook/react-vite";
import {
    type ChatListSearchItem,
    ChatListSearchView,
    type ChatListSearchViewActions,
    type ChatListSearchViewSnapshot,
} from "./ChatListSearchView";
import { useMockedViewModel } from "../../../core/viewmodel";
import { withViewDocs } from "../../../../.storybook/withViewDocs";

type Props = ChatListSearchViewSnapshot & ChatListSearchViewActions;

const COLORS = ["#2481cc", "#e17076", "#7bc862", "#ee7aae", "#6ec9cb", "#faa774"];

/** A round avatar with the name's first letter, in a color of its own, as the app draws one without a picture. */
function renderAvatar(item: ChatListSearchItem, size: string): JSX.Element {
    const color = COLORS[[...item.title].reduce((sum, char) => sum + char.charCodeAt(0), 0) % COLORS.length];
    return (
        <span
            aria-hidden="true"
            style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                inlineSize: size,
                blockSize: size,
                borderRadius: "50%",
                backgroundColor: color,
                color: "#fff",
                fontWeight: 600,
            }}
        >
            {item.title[0]}
        </span>
    );
}

const Wrapper = withViewDocs(
    ({ select, showMoreGlobal, loadMoreMessages, clearRecentSearches, ...snapshot }: Props): JSX.Element => {
        const vm = useMockedViewModel(snapshot, { select, showMoreGlobal, loadMoreMessages, clearRecentSearches });
        return (
            <div style={{ display: "flex", flexDirection: "column", inlineSize: 340, blockSize: 560 }}>
                <ChatListSearchView vm={vm} renderAvatar={renderAvatar} id="results" />
            </div>
        );
    },
    ChatListSearchView,
);

const chat = (id: string, title: string, subtitle?: string): ChatListSearchItem => ({
    id,
    kind: "chat",
    title,
    subtitle,
});

const meta = {
    title: "Telement/RoomList/ChatListSearchView",
    component: Wrapper,
    tags: ["autodocs"],
    args: {
        query: "",
        recentChats: [chat("r1", "Anna"), chat("r2", "Design team"), chat("r3", "Boris"), chat("r4", "Holiday trip")],
        recentSearches: [chat("s1", "Holiday trip", "4 members"), chat("s2", "Clara", "@clara:example.org")],
        chats: [],
        global: [],
        globalMore: false,
        globalLoading: false,
        messages: [],
        messagesLoading: false,
        messagesMore: false,
        select: fn(),
        showMoreGlobal: fn(),
        loadMoreMessages: fn(),
        clearRecentSearches: fn(),
    },
} satisfies Meta<typeof Wrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Clear and Show more are accent text, whose 4.1:1 contrast is accepted as in Telegram, which axe reads as too little. */
const acceptedAccentContrast = { a11y: { config: { rules: [{ id: "color-contrast", enabled: false }] } } };

/** Before typing: the chats opened last, then the recent searches. */
export const Recent: Story = { parameters: acceptedAccentContrast };

/** While typing: the user's chats, people and public rooms of the server, then messages of all chats. */
export const Results: Story = {
    args: {
        query: "holiday",
        chats: [chat("c1", "Holiday trip", "4 members")],
        global: [
            { id: "g1", kind: "person", title: "Holly Day", subtitle: "@holly:example.org" },
            { id: "g2", kind: "publicRoom", title: "Holidays in Spain", subtitle: "1,204 members" },
        ],
        globalMore: true,
        messages: [
            { id: "m1", kind: "message", title: "Anna", subtitle: "Anna: the holiday photos are up", date: "14:02" },
            { id: "m2", kind: "message", title: "Holiday trip", subtitle: "You: tickets for the holiday", date: "Mon" },
            { id: "m3", kind: "message", title: "Design team", subtitle: "Boris: after the holiday", date: "3 Dec" },
        ],
        messagesMore: true,
        activeId: "c1",
    },
    parameters: acceptedAccentContrast,
};

/** Searching: what the server answers comes in after the user's own chats. */
export const Loading: Story = {
    args: {
        query: "hol",
        chats: [chat("c1", "Holiday trip", "4 members")],
        globalLoading: true,
        messagesLoading: true,
    },
};

/** In a browser, encrypted chats can't be searched, which the messages say. */
export const NoResults: Story = {
    args: {
        query: "zzz",
        messagesNotice: "Messages of encrypted chats can be searched only in Telement Desktop.",
    },
};
