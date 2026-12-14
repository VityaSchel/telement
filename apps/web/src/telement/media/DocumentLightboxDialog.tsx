/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, Suspense, useReducer } from "react";
import { type MatrixEvent, MatrixEventEvent } from "matrix-js-sdk/src/matrix";
import {
    DocumentLightboxView,
    DocumentViewerView,
    useCreateAutoDisposedViewModel,
    useViewModel,
} from "@element-hq/web-shared-components";

import Modal from "../../Modal";
import ErrorBoundary from "../../components/views/elements/ErrorBoundary";
import { useTypedEventEmitter } from "../../hooks/useEventEmitter";
import { documentViewerForEvent, documentViewerForFile } from "../../utils/documentViewer";
import { type DocumentFile } from "../../@types/document-viewer";
import { DocumentLightboxViewModel } from "../../viewmodels/telement/media/DocumentLightboxViewModel";
import { MessageLightbox } from "./MessageLightbox";

interface DocumentLightboxDialogProps {
    /** The message whose file to show. Takes precedence over `file`. */
    mxEvent?: MatrixEvent;
    /** A file that doesn't come from a message, such as one a module opened, shown when there is no `mxEvent`. */
    file?: DocumentFile;
    /** Closes the dialog. */
    onFinished: () => void;
}

/**
 * The document viewer as a lightbox dialog, over the whole window like the picture viewer, with the document viewer
 * that can open the file under its top bar: a PDF or a Markdown file, from a message or from a module. Focus moves to
 * its first control, as in the picture viewer, stays inside it while it is open, the PDF's frame included, and returns
 * to what had it before. Its "…" button opens the message's options menu, as the picture viewer's does.
 */
export function DocumentLightboxDialog({ mxEvent, file, onFinished }: DocumentLightboxDialogProps): JSX.Element {
    const vm = useCreateAutoDisposedViewModel(() => new DocumentLightboxViewModel({ mxEvent, file, onFinished }));
    useViewModel(vm);

    // Redaction strips the event in place, so nothing else re-renders the dialog. The update is only scheduled here,
    // and the render runs once the content has gone.
    const [, forceUpdate] = useReducer((count: number) => count + 1, 0);
    useTypedEventEmitter(mxEvent, MatrixEventEvent.BeforeRedaction, forceUpdate);

    // Checked on every render, so that a redacted file shows the error rather than an empty viewer. It is a lookup in a
    // fixed list, so the viewer's component stays the same between renders.
    const viewer = mxEvent ? documentViewerForEvent(mxEvent) : file && documentViewerForFile(file);
    const Viewer = viewer?.Component;

    return (
        <MessageLightbox
            mxEvent={mxEvent}
            optionsAnchor={vm.optionsAnchor}
            permalinkCreator={vm.permalinkCreator}
            closeOptions={vm.closeOptions}
            onFinished={onFinished}
        >
            <DocumentLightboxView vm={vm}>
                {Viewer && vm.media ? (
                    <ErrorBoundary>
                        <Suspense fallback={<DocumentViewerView status="loading" />}>
                            <Viewer media={vm.media} onControlsChange={vm.setControls} />
                        </Suspense>
                    </ErrorBoundary>
                ) : (
                    <DocumentViewerView status="error" />
                )}
            </DocumentLightboxView>
        </MessageLightbox>
    );
}

/**
 * Opens a message's file, or a file from a module, in the document viewer.
 */
export function openDocumentLightbox(props: Omit<DocumentLightboxDialogProps, "onFinished">): void {
    Modal.createDialog(DocumentLightboxDialog, props, "mx_Dialog_lightbox", undefined, true);
}
