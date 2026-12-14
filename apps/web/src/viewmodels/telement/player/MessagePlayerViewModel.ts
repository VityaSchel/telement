/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    BaseViewModel,
    type MessagePlayerViewModel as MessagePlayerViewModelInterface,
    type MessagePlayerViewSnapshot,
} from "@element-hq/web-shared-components";

import { Action } from "../../../dispatcher/actions";
import defaultDispatcher from "../../../dispatcher/dispatcher";
import { type ViewRoomPayload } from "../../../dispatcher/payloads/ViewRoomPayload";
import { formatVideoTime } from "../../../telement/media/formatVideoTime";
import { setPlaybackSpeed } from "../../../telement/media/playbackSpeed";
import { type MessagePlayer, MessagePlayerEvent } from "../../../telement/player/MessagePlayer";
import { getSenderName } from "../../../utils/event/getSenderName";

export interface MessagePlayerViewModelProps {
    /** The player whose track the pane shows. */
    player: MessagePlayer;
}

/** The pane's snapshot of what the player plays, or an empty one while it plays nothing. */
function snapshotOf(player: MessagePlayer): MessagePlayerViewSnapshot {
    const track = player.track;
    const duration = track?.durationSeconds ?? 0;
    const position = track?.positionSeconds ?? 0;
    return {
        sender: track ? getSenderName(track.event) : "",
        kind: track?.kind ?? "voice",
        playing: track?.playing ?? false,
        progress: duration > 0 ? Math.min(1, position / duration) : 0,
        time: formatVideoTime(position),
        hasPrevious: player.hasPrevious,
        hasNext: player.hasNext,
        speed: player.playbackSpeed,
    };
}

/**
 * View model of the player's pane under the chat's header, following what the player plays wherever the user goes.
 */
export class MessagePlayerViewModel
    extends BaseViewModel<MessagePlayerViewSnapshot, MessagePlayerViewModelProps>
    implements MessagePlayerViewModelInterface
{
    public constructor(props: MessagePlayerViewModelProps) {
        super(props, snapshotOf(props.player));
        this.disposables.trackListener(props.player, MessagePlayerEvent.Update, this.onUpdate);
    }

    public togglePlay = (): void => {
        void this.props.player.toggle();
    };

    public previous = (): void => {
        void this.props.player.previous();
    };

    public next = (): void => {
        void this.props.player.next();
    };

    public close = (): void => {
        this.props.player.close();
    };

    public openMessage = (): void => {
        const event = this.props.player.track?.event;
        const roomId = event?.getRoomId();
        if (!event || !roomId) return;
        defaultDispatcher.dispatch<ViewRoomPayload>({
            action: Action.ViewRoom,
            room_id: roomId,
            event_id: event.getId(),
            highlighted: true,
            scroll_into_view: true,
        });
    };

    public seek = (fraction: number): void => {
        const duration = this.props.player.track?.durationSeconds ?? 0;
        void this.props.player.seek(fraction * duration);
    };

    public setSpeed = (speed: number): void => {
        void setPlaybackSpeed(speed);
    };

    private onUpdate = (): void => {
        this.snapshot.merge(snapshotOf(this.props.player));
    };
}
