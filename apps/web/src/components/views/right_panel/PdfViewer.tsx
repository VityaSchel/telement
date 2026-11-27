/*
Copyright 2026 Element Creations Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { logger } from "matrix-js-sdk/src/logger";
import { DocumentViewerView, type DocumentViewerStatus } from "@element-hq/web-shared-components";

import { type DocumentViewerProps } from "../../../utils/documentViewer";
import { flushPdfViewerState, getPdfViewerState, setPdfViewerState } from "../../../utils/pdfViewerState";
import {
    type PdfHostMessage,
    type PdfZoomDirection,
    parsePdfUsercontentMessage,
} from "../../../usercontent/pdf/protocol";
import { _t } from "../../../languageHandler";

const loggerPdf = logger.getChild("PdfViewer");

/** Served relative to the app; see the webpack config. */
export const PDF_USERCONTENT_URL = "usercontent/pdf/";

/** No `allow-same-origin`: the iframe gets an opaque origin. Popups let document links open new tabs. */
export const PDF_IFRAME_PERMISSIONS = "allow-scripts allow-popups allow-popups-to-escape-sandbox";

/** `%PDF-`, the signature every PDF carries. */
const PDF_HEADER = [0x25, 0x50, 0x44, 0x46, 0x2d];
/** How far in to look for the signature; the same distance pdf.js scans. */
const PDF_HEADER_SEARCH_LIMIT = 1024;

/** Numbers the iframe key of each file without an MXC URI. */
let fileKeyCounter = 0;

/** The whole file is held in memory while open. */
const MAX_PDF_BYTES = 256 * 1024 * 1024;

/** Whether the bytes carry a PDF signature. Not a security control; it just fails non-PDFs cleanly. */
function hasPdfHeader(data: Uint8Array): boolean {
    const lastStart = Math.min(data.length - PDF_HEADER.length, PDF_HEADER_SEARCH_LIMIT);

    for (let start = 0; start <= lastStart; start++) {
        if (PDF_HEADER.every((byte, offset) => data[start + offset] === byte)) return true;
    }

    return false;
}

/**
 * Shows a PDF attachment. pdf.js runs in a usercontent iframe with an opaque origin (see
 * `src/usercontent/pdf/` and `docs/usercontent.md`); this side fetches and checks the attachment,
 * hands the page and zoom controls to the full-window viewer's top bar (Telement), and remembers the
 * reading position per MXC URI. Messages from the iframe are validated before use.
 */
export function PdfViewer({ media, onControlsChange }: DocumentViewerProps): JSX.Element {
    const iframeRef = useRef<HTMLIFrameElement>(null);
    // A file from a module has no URI, so it gets a key of its own rather than sharing `undefined`.
    const iframeKey = useMemo(() => media.uri ?? `file-${++fileKeyCounter}`, [media]);
    /** The app's end of the channel the iframe hands over with `ready`. */
    const portRef = useRef<MessagePort | null>(null);
    const [status, setStatus] = useState<DocumentViewerStatus>("loading");
    const [currentPage, setCurrentPage] = useState(1);
    const [pageCount, setPageCount] = useState(0);

    useEffect(() => {
        const iframe = iframeRef.current;
        if (!iframe) return;

        setStatus("loading");
        setCurrentPage(1);
        setPageCount(0);

        let disposed = false;
        let isLoaded = false;
        let port: MessagePort | undefined;

        const send = (message: PdfHostMessage, transfer: Transferable[] = []): void => {
            port?.postMessage(message, transfer);
        };

        const fail = (error: unknown): void => {
            if (disposed) return;

            loggerPdf.error("Unable to load PDF", error);
            setStatus("error");
        };

        const loadDocument = async (): Promise<void> => {
            // The declared size is a claim, but a large one saves the download.
            if (media.size !== undefined && media.size > MAX_PDF_BYTES) {
                throw new Error("PDF attachment is too large");
            }

            const blob = await media.blob();
            if (blob.size === 0) {
                throw new Error("PDF attachment is empty");
            }
            if (blob.size > MAX_PDF_BYTES) {
                throw new Error("PDF attachment is too large");
            }

            const data = new Uint8Array(await blob.arrayBuffer());
            if (!hasPdfHeader(data)) {
                throw new Error("Attachment is not a PDF");
            }

            if (disposed) return;

            const saved = media.uri ? getPdfViewerState(media.uri) : undefined;
            // Telement: back where the reader was, but fitted to the window, as the viewer opens every document
            const position = saved && { page: saved.page, scale: "page-fit", left: saved.left, top: saved.top };

            // Transferred, not copied.
            send({ type: "load", data: data.buffer, position }, [data.buffer]);
        };

        const onPortMessage = (event: MessageEvent): void => {
            if (disposed) return;

            const message = parsePdfUsercontentMessage(event.data);
            if (!message) return;

            switch (message.type) {
                case "ready":
                    break;
                case "loaded":
                    isLoaded = true;
                    setPageCount(message.pageCount);
                    setCurrentPage(message.page);
                    setStatus("ready");
                    break;
                case "page":
                    setCurrentPage(message.page);
                    break;
                case "escape":
                    // Telement: keys pressed in the document stay in the iframe, so Escape is passed on as if
                    // pressed on the iframe, for the viewer to close
                    iframe.dispatchEvent(
                        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
                    );
                    break;
                case "position":
                    // Positions before `loaded` predate the restore.
                    if (!isLoaded) return;
                    if (media.uri) setPdfViewerState(media.uri, message.position);
                    break;
                case "error":
                    fail(new Error(message.message));
                    break;
            }
        };

        // The iframe posts `ready` to this window with its end of a MessageChannel; nothing else arrives here.
        const onWindowMessage = (event: MessageEvent): void => {
            // Only our iframe, and only with the "null" origin a sandboxed iframe has.
            if (disposed || event.source !== iframe.contentWindow || event.origin !== "null") return;

            const received = event.ports[0];
            if (parsePdfUsercontentMessage(event.data)?.type !== "ready" || !received) return;

            // A second `ready` means the iframe reloaded itself; it does not get the document again.
            if (port) return;
            port = received;
            portRef.current = received;
            received.onmessage = onPortMessage;
            void loadDocument().catch(fail);
        };

        // Listen before setting `src` so `ready` cannot be missed.
        window.addEventListener("message", onWindowMessage);
        iframe.src = PDF_USERCONTENT_URL;

        return () => {
            disposed = true;
            window.removeEventListener("message", onWindowMessage);
            port?.close();
            portRef.current = null;

            // Don't leave the last position sitting in the debounce.
            flushPdfViewerState();
        };
    }, [media]);

    const goToPage = useCallback((page: number): void => {
        // The iframe reports the new page back via `page`.
        const message: PdfHostMessage = { type: "go_to_page", page };
        portRef.current?.postMessage(message);
    }, []);

    const zoom = useCallback((direction: PdfZoomDirection): void => {
        const message: PdfHostMessage = { type: "zoom", direction };
        portRef.current?.postMessage(message);
    }, []);

    const zoomIn = useCallback((): void => zoom("in"), [zoom]);
    const zoomOut = useCallback((): void => zoom("out"), [zoom]);

    // Telement: the page field and the zoom buttons are in the viewer's top bar, once the document is laid out.
    useEffect(() => {
        onControlsChange?.(pageCount > 0 ? { currentPage, pageCount, goToPage, zoomIn, zoomOut } : undefined);
    }, [onControlsChange, currentPage, pageCount, goToPage, zoomIn, zoomOut]);

    useEffect(() => () => onControlsChange?.(), [onControlsChange]);

    return (
        <DocumentViewerView status={status}>
            {/* Keyed on the file so a new document gets a fresh iframe, even when neither file has a URI.
                `src` is set by the effect above. */}
            <iframe
                key={iframeKey}
                ref={iframeRef}
                className="mx_PdfViewer_iframe"
                data-testid="pdf-iframe"
                sandbox={PDF_IFRAME_PERMISSIONS}
                title={media.name ?? _t("pdf_viewer|title")}
            />
        </DocumentViewerView>
    );
}
