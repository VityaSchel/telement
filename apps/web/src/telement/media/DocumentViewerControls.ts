/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/**
 * What a document viewer offers the full-window viewer's top bar once its document is laid out: the page field and
 * the zoom buttons of a PDF. A viewer without pages or zoom, such as the Markdown viewer, offers none.
 */
export interface DocumentViewerControls {
    /** The page at the top of the view, from 1. */
    currentPage: number;
    /** How many pages the document has. */
    pageCount: number;
    /** Scrolls to the start of a page, from 1. */
    goToPage: (page: number) => void;
    /** Zooms in a step. */
    zoomIn: () => void;
    /** Zooms out a step. */
    zoomOut: () => void;
}
