/*
Copyright 2026 Element Creations Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE in the repository root for full details.
*/

import { type ComponentType, lazy } from "react";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { type FileContent, type MediaEventContent } from "matrix-js-sdk/src/types";

import { type DocumentFile, type DocumentMedia } from "../@types/document-viewer";
import { _t } from "../languageHandler";
import { MediaEventHelper } from "./MediaEventHelper";
import { isPdfMimetype } from "./pdfViewer";
import { isMarkdownFile } from "./markdownViewer";
import { type DocumentViewerControls } from "../telement/media/DocumentViewerControls";

/** The props every document viewer component takes. */
export interface DocumentViewerProps {
    media: DocumentMedia;
    /**
     * Telement: called with the controls the full-window viewer's top bar shows for the document, such as a PDF's
     * page field and zoom, whenever they change, and with nothing while there are none.
     */
    onControlsChange?: (controls?: DocumentViewerControls) => void;
}

/** A viewer for one kind of attachment, shown in the full-window document viewer. */
export interface DocumentViewer {
    /** Whether this viewer can open a file with the given mimetype and name. */
    matches: (file: { mimetype?: string; name?: string }) => boolean;
    /** Label for the timeline action that opens the viewer, in the current language. */
    openLabel: () => string;
    /**
     * Renders the attachment. Loaded on first use, so that a viewer's dependencies stay out of the
     * bundle until someone opens a file it handles.
     */
    Component: ComponentType<DocumentViewerProps>;
}

/** Code split a viewer component, typed against the props every viewer takes. */
function lazyViewer(load: () => Promise<ComponentType<DocumentViewerProps>>): ComponentType<DocumentViewerProps> {
    return lazy(() => load().then((Component) => ({ default: Component })));
}

/**
 * The viewers, in the order they are tried: the first whose `matches` accepts a file opens it.
 * Supporting another format is a matter of adding an entry here.
 */
const DOCUMENT_VIEWERS: readonly DocumentViewer[] = [
    {
        matches: ({ mimetype }) => isPdfMimetype(mimetype),
        openLabel: () => _t("pdf_viewer|open"),
        Component: lazyViewer(() =>
            import("../components/views/right_panel/PdfViewer").then((module) => module.PdfViewer),
        ),
    },
    {
        matches: ({ mimetype, name }) => isMarkdownFile(mimetype, name),
        openLabel: () => _t("markdown_viewer|open"),
        Component: lazyViewer(() =>
            import("../components/views/right_panel/MarkdownViewer").then((module) => module.MarkdownViewer),
        ),
    },
];

/** The viewer, if any, that can open this event's attachment. */
export function documentViewerForEvent(mxEvent: MatrixEvent): DocumentViewer | undefined {
    if (!MediaEventHelper.isEligible(mxEvent)) return;

    const content = mxEvent.getContent<MediaEventContent & FileContent>();
    const file = { mimetype: content.info?.mimetype, name: content.filename || content.body };
    return DOCUMENT_VIEWERS.find((viewer) => viewer.matches(file));
}

/** The viewer, if any, that can open a file with this mimetype and name. */
export function documentViewerForFile(file: Pick<DocumentFile, "mimetype" | "name">): DocumentViewer | undefined {
    return DOCUMENT_VIEWERS.find((viewer) => viewer.matches(file));
}

/**
 * Adapt an event's media to the handle a viewer wants, if some viewer can open it. `sourceBlob`
 * decrypts transparently, so the viewer never has to know whether the room is encrypted.
 */
export function documentMediaForEvent(mxEvent: MatrixEvent, helper?: MediaEventHelper): DocumentMedia | undefined {
    if (!documentViewerForEvent(mxEvent)) return;

    const mediaEventHelper = helper ?? new MediaEventHelper(mxEvent);
    const size = mxEvent.getContent<MediaEventContent>().info?.size;

    return {
        uri: mediaEventHelper.media.srcMxc,
        name: mediaEventHelper.fileName,
        size: typeof size === "number" && Number.isFinite(size) && size >= 0 ? size : undefined,
        blob: () => mediaEventHelper.sourceBlob.value,
    };
}

/**
 * Adapt a file to the handle a viewer wants, if some viewer can open it. The file has no MXC URI, so
 * viewers keep no per-file state for it.
 */
export function documentMediaForFile(file: DocumentFile): DocumentMedia | undefined {
    if (!documentViewerForFile(file)) return;

    return { name: file.name, blob: file.blob };
}

/**
 * Telement: open the given event's attachment in the full-window document viewer, like a picture. The viewer picks
 * the document viewer with {@link documentViewerForEvent}.
 *
 * Loaded on first use, which also keeps the viewer, with the message menu it offers, out of an import cycle with the
 * message bodies that reach this module.
 */
export function openDocumentViewer(mxEvent: MatrixEvent): void {
    void import("../telement/media/DocumentLightboxDialog").then(({ openDocumentLightbox }) =>
        openDocumentLightbox({ mxEvent }),
    );
}

/**
 * Telement: open the given file in the full-window document viewer. The viewer picks the document viewer with
 * {@link documentViewerForFile}.
 */
export function openDocumentViewerForFile(file: DocumentFile): void {
    void import("../telement/media/DocumentLightboxDialog").then(({ openDocumentLightbox }) =>
        openDocumentLightbox({ file }),
    );
}
