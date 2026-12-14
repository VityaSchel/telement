/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MouseEvent } from "react";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";
import { type MediaEventContent } from "matrix-js-sdk/src/types";
import {
    BaseViewModel,
    type DocumentLightboxViewModel as DocumentLightboxViewModelInterface,
    type DocumentLightboxViewSnapshot,
} from "@element-hq/web-shared-components";

import { _t } from "../../../languageHandler";
import { MatrixClientPeg } from "../../../MatrixClientPeg";
import { MediaEventHelper } from "../../../utils/MediaEventHelper";
import { presentableTextForFile } from "../../../utils/FileUtils";
import { RoomPermalinkCreator } from "../../../utils/permalinks/Permalinks";
import { documentMediaForEvent, documentMediaForFile } from "../../../utils/documentViewer";
import { type DocumentFile, type DocumentMedia } from "../../../@types/document-viewer";
import { type DocumentViewerControls } from "../../../telement/media/DocumentViewerControls";
import {
    checkCanSave,
    getLightboxSender,
    showMessageInRoom,
    showSenderProfile,
} from "../../../telement/media/lightboxMessage";
import { saveAs, saveMediaAs } from "../../../telement/media/saveMediaAs";
import { isHighContrast } from "../../../telement/media/isHighContrast";

/** Props for {@link DocumentLightboxViewModel}. */
export interface DocumentLightboxViewModelProps {
    /**
     * The message whose file to show. Takes precedence over `file`.
     */
    mxEvent?: MatrixEvent;
    /**
     * A file that doesn't come from a message, such as one a module opened, shown when there is no `mxEvent`.
     */
    file?: DocumentFile;
    /**
     * Closes the viewer.
     */
    onFinished: () => void;
}

/**
 * View model of the full-window document viewer ({@link DocumentLightboxView}): the picture viewer's top bar for a
 * document, which the document viewer under it, such as {@link PdfViewer}, fills in with its controls.
 *
 * The page field follows the document as it scrolls, except while it holds a page the user typed: Enter or leaving the
 * field goes to that page, and Escape abandons it.
 */
export class DocumentLightboxViewModel
    extends BaseViewModel<DocumentLightboxViewSnapshot, DocumentLightboxViewModelProps>
    implements DocumentLightboxViewModelInterface
{
    /**
     * The file as a document viewer reads it, or nothing when no document viewer can open it.
     */
    public readonly media?: DocumentMedia;
    /**
     * Creates the links to the message.
     */
    public readonly permalinkCreator?: RoomPermalinkCreator;
    private readonly mediaEventHelper?: MediaEventHelper;
    private controls?: DocumentViewerControls;
    private pageTyped = false;
    private optionsButtonRect?: DOMRect;

    public constructor(props: DocumentLightboxViewModelProps) {
        const permalinkCreator = DocumentLightboxViewModel.createPermalinkCreator(props);
        super(props, DocumentLightboxViewModel.computeInitialSnapshot(props, permalinkCreator));
        this.permalinkCreator = permalinkCreator;

        const { mxEvent, file } = props;
        if (mxEvent && MediaEventHelper.isEligible(mxEvent)) {
            const mediaEventHelper = new MediaEventHelper(mxEvent);
            this.mediaEventHelper = mediaEventHelper;
            this.disposables.track(() => mediaEventHelper.destroy());
            this.media = documentMediaForEvent(mxEvent, mediaEventHelper);
        } else if (!mxEvent && file) {
            this.media = documentMediaForFile(file);
        }

        void this.checkSaving();
    }

    private static createPermalinkCreator({
        mxEvent,
    }: DocumentLightboxViewModelProps): RoomPermalinkCreator | undefined {
        const room = mxEvent && MatrixClientPeg.safeGet().getRoom(mxEvent.getRoomId());
        if (!room) return undefined;
        const permalinkCreator = new RoomPermalinkCreator(room);
        permalinkCreator.load();
        return permalinkCreator;
    }

    private static computeInitialSnapshot(
        { mxEvent, file }: DocumentLightboxViewModelProps,
        permalinkCreator?: RoomPermalinkCreator,
    ): DocumentLightboxViewSnapshot {
        const common = {
            pageCount: 0,
            currentPage: 1,
            pageInput: "1",
            canZoom: false,
            saving: false,
            optionsOpen: false,
            highContrast: isHighContrast(),
        };

        if (!mxEvent) {
            return {
                ...common,
                canViewSender: false,
                title: file?.name || _t("document_viewer|title"),
                canSave: !!file,
                hasOptions: false,
            };
        }

        return {
            ...common,
            ...getLightboxSender(mxEvent, permalinkCreator),
            title: presentableTextForFile(mxEvent.getContent<MediaEventContent>(), _t("document_viewer|title"), true),
            canSave: MediaEventHelper.isEligible(mxEvent),
            hasOptions: true,
        };
    }

    private async checkSaving(): Promise<void> {
        const check = this.props.mxEvent && checkCanSave(this.props.mxEvent);
        if (!check) return;
        this.snapshot.merge({ canSave: false });
        const canSave = await check;
        if (!this.isDisposed) this.snapshot.merge({ canSave });
    }

    /**
     * Called by the document viewer with the controls it offers the top bar, and with nothing while it offers none.
     */
    public setControls = (controls?: DocumentViewerControls): void => {
        this.controls = controls;
        const currentPage = controls?.currentPage ?? 1;
        this.snapshot.merge({
            pageCount: controls?.pageCount ?? 0,
            currentPage,
            canZoom: !!controls,
            ...(this.pageTyped ? {} : { pageInput: String(currentPage) }),
        });
    };

    public onClose = (): void => {
        this.props.onFinished();
    };

    public onSaveClick = async (): Promise<void> => {
        const { mxEvent, file } = this.props;
        if (this.snapshot.current.saving || !this.snapshot.current.canSave) return;
        this.snapshot.merge({ saving: true });
        try {
            if (mxEvent) {
                await saveMediaAs(mxEvent, this.mediaEventHelper);
            } else if (file) {
                await saveAs(file.name || _t("document_viewer|title"), file.blob);
            }
        } finally {
            if (!this.isDisposed) this.snapshot.merge({ saving: false });
        }
    };

    /** Where the open options menu's button is, which the menu opens next to. */
    public get optionsAnchor(): DOMRect | undefined {
        return this.snapshot.current.optionsOpen ? this.optionsButtonRect : undefined;
    }

    public onOptionsClick = (button: HTMLElement): void => {
        this.optionsButtonRect = button.getBoundingClientRect();
        this.snapshot.merge({ optionsOpen: true });
    };

    /** Called when the options menu closes. */
    public closeOptions = (): void => {
        this.snapshot.merge({ optionsOpen: false });
    };

    public onSenderClick = (): void => {
        if (this.props.mxEvent && showSenderProfile(this.props.mxEvent)) this.props.onFinished();
    };

    public onDateClick = (event: MouseEvent<HTMLAnchorElement>): void => {
        // The link can still be opened in a new tab or copied, but a plain click shows the message in Telement.
        event.preventDefault();
        // Only a message's viewer shows the date.
        if (this.props.mxEvent) showMessageInRoom(this.props.mxEvent);
        this.props.onFinished();
    };

    public zoomIn = (): void => {
        this.controls?.zoomIn();
    };

    public zoomOut = (): void => {
        this.controls?.zoomOut();
    };

    public onPageInputChange = (value: string): void => {
        this.pageTyped = true;
        this.snapshot.merge({ pageInput: value });
    };

    public onPageInputBlur = (): void => {
        if (this.pageTyped) this.goToTypedPage();
    };

    public onPageInputCancel = (): void => {
        this.resetPageInput();
    };

    public onPageSubmit = (): void => {
        this.goToTypedPage();
    };

    private goToTypedPage(): void {
        const page = Number(this.snapshot.current.pageInput.trim());
        const { pageCount } = this.snapshot.current;
        if (this.controls && Number.isInteger(page) && page >= 1 && page <= pageCount) {
            this.pageTyped = false;
            // The document reports the page back once it has scrolled there.
            this.controls.goToPage(page);
        } else {
            this.resetPageInput();
        }
    }

    private resetPageInput(): void {
        this.pageTyped = false;
        this.snapshot.merge({ pageInput: String(this.snapshot.current.currentPage) });
    }
}
