/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { logger } from "matrix-js-sdk/src/logger";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";
import {
    BaseViewModel,
    type VideoNoteQuoteViewModel as VideoNoteQuoteViewModelInterface,
    type VideoNoteQuoteViewSnapshot,
} from "@element-hq/web-shared-components";

import { _t } from "../../../languageHandler";
import { mediaFromContent } from "../../../customisations/Media";
import { type MediaEventHelper } from "../../../utils/MediaEventHelper";

/** Props for {@link VideoNoteQuoteViewModel}. */
export interface VideoNoteQuoteViewModelProps {
    /**
     * The quoted video note.
     */
    mxEvent: MatrixEvent;
    /**
     * Helper that decrypts the note's still in encrypted rooms.
     */
    mediaEventHelper?: MediaEventHelper;
    /**
     * Whether media may be shown for the note, from the "Show media" setting and the user's choice for the note.
     */
    mediaVisible: boolean;
}

/**
 * View model of the body of a reply quote of a round video note (MSC4546): "Video message" beside the note's still.
 *
 * The still is the note's thumbnail, decrypted in encrypted rooms. The quote draws a plain circle while it is
 * decrypted, when media is hidden, when the note has no still and when it can't be decrypted.
 */
export class VideoNoteQuoteViewModel
    extends BaseViewModel<VideoNoteQuoteViewSnapshot, VideoNoteQuoteViewModelProps>
    implements VideoNoteQuoteViewModelInterface
{
    /** The decrypted still of a note in an encrypted room, once decrypted. */
    private decryptedThumbnailUrl: string | null = null;

    public constructor(props: VideoNoteQuoteViewModelProps) {
        super(props, {
            label: _t("telement|video_note|preview"),
            thumbnailSrc: VideoNoteQuoteViewModel.getThumbnailSrc(props, null),
        });
    }

    private static getThumbnailSrc(
        props: VideoNoteQuoteViewModelProps,
        decryptedThumbnailUrl: string | null,
    ): string | undefined {
        if (!props.mediaVisible) return undefined;
        const media = mediaFromContent(props.mxEvent.getContent());
        if (media.isEncrypted) return decryptedThumbnailUrl ?? undefined;
        return media.thumbnailHttp ?? undefined;
    }

    private updateThumbnailSrc(): void {
        this.snapshot.merge({
            thumbnailSrc: VideoNoteQuoteViewModel.getThumbnailSrc(this.props, this.decryptedThumbnailUrl),
        });
    }

    /**
     * Decrypts the still of a note in an encrypted room, if media may be shown and it hasn't been decrypted yet.
     */
    public loadThumbnail = async (): Promise<void> => {
        const { mxEvent, mediaEventHelper, mediaVisible } = this.props;
        if (!mediaVisible || !mediaEventHelper?.media.isEncrypted || this.decryptedThumbnailUrl !== null) return;

        try {
            const decryptedThumbnailUrl = await mediaEventHelper.thumbnailUrl.value;
            // The quote may have gone, or moved to another note, while the still was decrypted
            if (this.isDisposed || mxEvent !== this.props.mxEvent || mediaEventHelper !== this.props.mediaEventHelper) {
                return;
            }
            this.decryptedThumbnailUrl = decryptedThumbnailUrl;
            this.updateThumbnailSrc();
        } catch (error) {
            // A failed still leaves the plain circle: the label still says what was quoted
            logger.warn("Unable to decrypt the still of a quoted video note: ", error);
        }
    };

    /**
     * Shows another note, or the same note's media through another helper, as after the note is decrypted.
     */
    public setEvent(mxEvent: MatrixEvent, mediaEventHelper?: MediaEventHelper): void {
        if (this.props.mxEvent === mxEvent && this.props.mediaEventHelper === mediaEventHelper) return;
        this.props = { ...this.props, mxEvent, mediaEventHelper };
        this.decryptedThumbnailUrl = null;
        this.updateThumbnailSrc();
        void this.loadThumbnail();
    }

    /**
     * Shows or hides the still as media is shown or hidden.
     */
    public setMediaVisible(mediaVisible: boolean): void {
        if (this.props.mediaVisible === mediaVisible) return;
        this.props = { ...this.props, mediaVisible };
        this.updateThumbnailSrc();
        void this.loadThumbnail();
    }
}
