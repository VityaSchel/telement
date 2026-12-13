/*
Copyright 2024 New Vector Ltd.
Copyright 2021 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React from "react";

import { _t } from "../../../languageHandler";
import RecordingPlayback from "../audio_messages/RecordingPlayback";
import MAudioBody from "./MAudioBody";
import MediaProcessingError from "./shared/MediaProcessingError";
import { isVoiceMessage } from "../../../utils/EventUtils";
import { PlaybackQueue } from "../../../audio/PlaybackQueue";
import { type Playback } from "../../../audio/Playback";
import RoomContext from "../../../contexts/RoomContext";
import { VoiceMessagePlaceholder } from "../../../telement/media/VoiceMessagePlaceholder";
import { getPlaybackSpeed, watchPlaybackSpeed } from "../../../telement/media/playbackSpeed";
import { VoiceMessagePlaybackSpeed } from "../../../telement/media/VoiceMessagePlaybackSpeed";
import { MessagePlayer } from "../../../telement/player/MessagePlayer";

export default class MVoiceMessageBody extends MAudioBody {
    public static contextType = RoomContext;
    declare public context: React.ContextType<typeof RoomContext>;

    private stopWatchingSpeed?: () => void;

    public componentDidMount(): Promise<void> {
        // Telement: voice messages play at the speed of the pill beside their length, which each device remembers
        this.stopWatchingSpeed = watchPlaybackSpeed((speed) => {
            if (this.state.playback) this.state.playback.rate = speed;
        });
        return super.componentDidMount();
    }

    public componentWillUnmount(): void {
        this.stopWatchingSpeed?.();
        super.componentWillUnmount();
    }

    protected onMount(playback: Playback): void {
        playback.rate = getPlaybackSpeed();
        if (isVoiceMessage(this.props.mxEvent)) {
            PlaybackQueue.forRoom(this.props.mxEvent.getRoomId()!).unsortedEnqueue(this.props.mxEvent, playback);
            // Telement: the player takes it once it plays, and plays the next voice or video message after it
            MessagePlayer.instance.followVoice(this.props.mxEvent, playback);
        }
    }

    // A voice message is an audio file but rendered in a special way.
    public render(): React.ReactNode {
        if (this.state.error) {
            return (
                <MediaProcessingError className="mx_MVoiceMessageBody">
                    {_t("timeline|m.audio|error_processing_voice_message")}
                </MediaProcessingError>
            );
        }

        if (!this.state.playback) {
            return (
                <span className="mx_MVoiceMessageBody">
                    <VoiceMessagePlaceholder
                        mxEvent={this.props.mxEvent}
                        onCancel={this.onCancelDownload}
                        onRestart={this.onRestartDownload}
                    />
                </span>
            );
        }

        // At this point we should have a playable state
        return (
            <span className="mx_MVoiceMessageBody">
                <RecordingPlayback playback={this.state.playback} speedButton={<VoiceMessagePlaybackSpeed />} />
            </span>
        );
    }
}
