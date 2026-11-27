/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode } from "react";
import { fn } from "storybook/test";

import type { Meta, StoryObj } from "@storybook/react-vite";
import avatarImage from "../../../../static/profile-pics/profile1.png";
import {
    DocumentLightboxView,
    type DocumentLightboxViewActions,
    type DocumentLightboxViewSnapshot,
} from "./DocumentLightboxView";
import { useMockedViewModel } from "../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../.storybook/withViewDocs";

/** Stands in for the document the app shows under the top bar: a PDF's first page, or a Markdown file's text. */
type Surface = "pdf" | "markdown";

type DocumentLightboxViewProps = DocumentLightboxViewSnapshot & DocumentLightboxViewActions & { surface: Surface };

function PdfPage(): JSX.Element {
    return (
        <div style={{ display: "flex", justifyContent: "center", padding: "16px", overflow: "hidden" }}>
            <div style={{ aspectRatio: "210 / 297", height: "100%", backgroundColor: "#fff" }} />
        </div>
    );
}

function MarkdownText(): JSX.Element {
    return (
        <div style={{ overflow: "auto", padding: "24px max(16px, calc((100% - 720px) / 2))" }}>
            <h1 style={{ font: "var(--cpd-font-heading-lg-semibold)", margin: "0 0 8px" }}>Release notes</h1>
            <p style={{ margin: 0 }}>The document's text, in a readable column on the viewer's dark backdrop.</p>
        </div>
    );
}

const DocumentLightboxViewWrapperImpl = ({
    surface,
    onClose,
    onSaveClick,
    onOptionsClick,
    onSenderClick,
    onDateClick,
    zoomIn,
    zoomOut,
    onPageInputChange,
    onPageInputBlur,
    onPageInputCancel,
    onPageSubmit,
    ...snapshotProps
}: DocumentLightboxViewProps): ReactNode => {
    const vm = useMockedViewModel(snapshotProps, {
        onClose,
        onSaveClick,
        onOptionsClick,
        onSenderClick,
        onDateClick,
        zoomIn,
        zoomOut,
        onPageInputChange,
        onPageInputBlur,
        onPageInputCancel,
        onPageSubmit,
    });
    return <DocumentLightboxView vm={vm}>{surface === "pdf" ? <PdfPage /> : <MarkdownText />}</DocumentLightboxView>;
};

const DocumentLightboxViewWrapper = withViewDocs(DocumentLightboxViewWrapperImpl, DocumentLightboxView);

const meta = {
    title: "Telement/Media/DocumentLightboxView",
    component: DocumentLightboxViewWrapper,
    tags: ["autodocs"],
    decorators: [
        // The app draws the viewer over the lightbox's dark backdrop.
        (Story) => (
            <div style={{ height: "560px", backgroundColor: "#000" }}>
                <Story />
            </div>
        ),
    ],
    argTypes: {
        surface: {
            options: ["pdf", "markdown"],
            control: { type: "select" },
        },
    },
    args: {
        surface: "pdf",
        senderName: "Alice",
        senderId: "@alice:example.org",
        canViewSender: true,
        senderAvatarUrl: avatarImage,
        dateLabel: "Thu, Nov 26, 2026, 10:05 AM",
        dateHref: "https://matrix.to/#/!room:example.org/$event",
        title: "Spring guide cover brief.pdf (64.8 KB)",
        pageCount: 2,
        currentPage: 1,
        pageInput: "1",
        canZoom: true,
        canSave: true,
        saving: false,
        hasOptions: true,
        optionsOpen: false,
        highContrast: false,
        onClose: fn(),
        onSaveClick: fn(),
        onOptionsClick: fn(),
        onSenderClick: fn(),
        onDateClick: fn(),
        zoomIn: fn(),
        zoomOut: fn(),
        onPageInputChange: fn(),
        onPageInputBlur: fn(),
        onPageInputCancel: fn(),
        onPageSubmit: fn(),
    },
} satisfies Meta<typeof DocumentLightboxViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Pdf: Story = {};

/** A PDF before it is laid out: its page field and zoom buttons wait for its pages. */
export const Loading: Story = {
    args: {
        pageCount: 0,
        canZoom: false,
    },
};

/** Markdown has no pages and no zoom. */
export const Markdown: Story = {
    args: {
        surface: "markdown",
        title: "Release notes.md (2.1 KB)",
        pageCount: 0,
        canZoom: false,
    },
};

/** A file a module opened has no message: no sender, and no options. */
export const FromModule: Story = {
    args: {
        surface: "markdown",
        senderName: undefined,
        senderId: undefined,
        senderAvatarUrl: undefined,
        dateLabel: undefined,
        dateHref: undefined,
        title: "notes.md",
        pageCount: 0,
        canZoom: false,
        hasOptions: false,
    },
};

export const Saving: Story = {
    args: {
        saving: true,
    },
};
