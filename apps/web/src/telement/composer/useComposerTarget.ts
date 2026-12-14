/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type MatrixEvent, type Room, THREAD_RELATION_TYPE } from "matrix-js-sdk/src/matrix";

import { useMatrixClientContext } from "../../contexts/MatrixClientContext";
import { useScopedRoomContext } from "../../contexts/ScopedRoomContext";
import { type TimelineRenderingType } from "../../contexts/RoomContext";
import type { StickersTabProps } from "./StickersTab";

/** Where the composer would send a message, which the drawer's tabs send to as well. */
export interface ComposerTarget {
    client: MatrixClient;
    room: Room;
    /** The thread the composer writes in, if any. */
    threadId: string | null;
    /** The message the composer replies to, if any. */
    replyToEvent?: MatrixEvent;
    timelineRenderingType: TimelineRenderingType;
    /** Closes the drawer. */
    onFinished: () => void;
}

/**
 * Where the composer would send a message: its room, thread and reply.
 */
export function useComposerTarget({ room, relation, replyToEvent, onFinished }: StickersTabProps): ComposerTarget {
    const client = useMatrixClientContext();
    const { timelineRenderingType } = useScopedRoomContext("timelineRenderingType");
    return {
        client,
        room,
        threadId: relation?.rel_type === THREAD_RELATION_TYPE.name ? (relation.event_id ?? null) : null,
        replyToEvent,
        timelineRenderingType,
        onFinished,
    };
}
