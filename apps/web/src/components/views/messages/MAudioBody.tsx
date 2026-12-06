/*
Copyright 2024 New Vector Ltd.
Copyright 2021 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect } from "react";
import { logger } from "matrix-js-sdk/src/logger";
import { type IContent } from "matrix-js-sdk/src/matrix";
import { type MediaEventContent } from "matrix-js-sdk/src/types";
import { AudioPlayerView, useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import { type Playback } from "../../../audio/Playback";
import { _t } from "../../../languageHandler";
import { type IBodyProps } from "./IBodyProps";
import { PlaybackManager } from "../../../audio/PlaybackManager";
import MediaProcessingError from "./shared/MediaProcessingError";
import { AudioPlayerViewModel } from "../../../viewmodels/room/timeline/event-tile/body/AudioPlayerViewModel";
import { presentableTextForFile } from "../../../utils/FileUtils";
import { AudioPlaceholder } from "../../../telement/media/AudioPlaceholder";

interface IState {
    error?: boolean;
    playback?: Playback;
}

export default class MAudioBody extends React.PureComponent<IBodyProps, IState> {
    public state: IState = {};

    /** Telement: whether the user cancelled the file's download, which then fails without being an error. */
    private downloadCancelled = false;

    /** Telement: the share of its event's playback this view holds, which it gives back as it unmounts. */
    private heldPlayback?: Playback;
    private unmounted = false;

    public componentDidMount(): Promise<void> {
        this.unmounted = false;
        return this.loadPlayback();
    }

    protected readonly onCancelDownload = (): void => {
        this.downloadCancelled = true;
    };

    protected readonly onRestartDownload = (): void => {
        this.downloadCancelled = false;
        void this.loadPlayback();
    };

    private async loadPlayback(): Promise<void> {
        // Telement: another view of this message, such as the timeline's while this is its reply quote, may already
        // play it. This view shows that playback rather than a second one, which would stop it as it got ready.
        const eventId = this.props.mxEvent.getId();
        const shared = eventId ? PlaybackManager.instance.acquireEventPlayback(eventId) : undefined;
        if (shared) {
            this.showPlayback(shared);
            return;
        }

        let buffer: ArrayBuffer;
        try {
            try {
                const blob = await this.props.mediaEventHelper!.sourceBlob.value;
                buffer = await blob.arrayBuffer();
            } catch (e) {
                // The download ring shows the cancelled download, which the user can start again
                if (this.downloadCancelled) return;
                this.setState({ error: true });
                logger.warn("Unable to decrypt audio message", e);
                return; // stop processing the audio file
            }
        } catch (e) {
            this.setState({ error: true });
            logger.warn("Unable to decrypt/download audio message", e);
            return; // stop processing the audio file
        }

        // Telement: the view went away while the file downloaded
        if (this.unmounted) return;

        // We should have a buffer to work with now: let's set it up

        // Note: we don't actually need a waveform to render an audio event, but voice messages do.
        const content = this.props.mxEvent.getContent<MediaEventContent & IContent>();
        const waveform = content?.["org.matrix.msc1767.audio"]?.waveform?.map((p: number) => p / 1024);

        // We should have a buffer to work with now: let's set it up
        const playback = eventId
            ? PlaybackManager.instance.createEventPlayback(eventId, buffer, waveform)
            : PlaybackManager.instance.createPlaybackInstance(buffer, waveform);
        playback.clockInfo.populatePlaceholdersFrom(this.props.mxEvent);
        this.showPlayback(playback);
        // Note: the components later on will handle preparing the Playback class for us
    }

    private showPlayback(playback: Playback): void {
        // A view that went away, or that loaded the playback twice as React mounted it twice, gives back the share
        if (this.unmounted || this.heldPlayback) {
            PlaybackManager.instance.releasePlayback(playback);
            return;
        }
        this.heldPlayback = playback;
        this.setState({ playback });
        this.onMount(playback);
    }

    protected onMount(playback: Playback): void {}

    public componentWillUnmount(): void {
        this.unmounted = true;
        if (this.heldPlayback) PlaybackManager.instance.releasePlayback(this.heldPlayback);
        this.heldPlayback = undefined;
    }

    public render(): React.ReactNode {
        if (this.state.error) {
            return (
                <MediaProcessingError className="mx_MAudioBody">
                    {_t("timeline|m.audio|error_processing_audio")}
                </MediaProcessingError>
            );
        }

        if (this.props.forExport) {
            const content = this.props.mxEvent.getContent();
            // During export, the content url will point to the MSC, which will later point to a local url
            const contentUrl = content.file?.url || content.url;
            return (
                <span className="mx_MAudioBody">
                    <audio src={contentUrl} controls />
                </span>
            );
        }

        if (!this.state.playback) {
            return (
                <span className="mx_MAudioBody">
                    <AudioPlaceholder
                        mxEvent={this.props.mxEvent}
                        onCancel={this.onCancelDownload}
                        onRestart={this.onRestartDownload}
                    />
                </span>
            );
        }

        // At this point we should have a playable state
        return (
            <span className="mx_MAudioBody">
                <AudioPlayer
                    playback={this.state.playback}
                    mediaName={presentableTextForFile(
                        this.props.mxEvent.getContent<MediaEventContent>(),
                        undefined,
                        false,
                    )}
                />
            </span>
        );
    }
}

interface AudioPlayerProps {
    /**
     * The playback instance to control audio playback.
     */
    playback: Playback;
    /**
     * The name of the media being played
     */
    mediaName: string;
}

/**
 * AudioPlayer component that initializes the AudioPlayerViewModel and renders the AudioPlayerView.
 */
function AudioPlayer({ playback, mediaName }: AudioPlayerProps): JSX.Element {
    const vm = useCreateAutoDisposedViewModel(() => new AudioPlayerViewModel({ playback, mediaName }));
    useEffect(() => {
        vm.setProps({ playback, mediaName });
    }, [playback, mediaName, vm]);

    return <AudioPlayerView vm={vm} />;
}
