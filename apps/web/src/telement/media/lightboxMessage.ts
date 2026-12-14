/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import SettingsStore from "../../settings/SettingsStore";
import dis from "../../dispatcher/dispatcher";
import { Action } from "../../dispatcher/actions";
import { type ViewRoomPayload } from "../../dispatcher/payloads/ViewRoomPayload";
import { type ViewUserPayload } from "../../dispatcher/payloads/ViewUserPayload";
import { formatFullDate } from "../../DateUtils";
import { mediaFromMxc } from "../../customisations/Media";
import { MediaEventHelper } from "../../utils/MediaEventHelper";
import { type RoomPermalinkCreator } from "../../utils/permalinks/Permalinks";
import { checkMediaSavingAllowed } from "./saveMediaAs";

const AVATAR_SIZE = 64;

/** The sender and the date of a message, as the top bar of a media viewer shows them. */
export interface LightboxSender {
    /** The sender's display name, or their ID when the room doesn't know them. */
    senderName: string;
    /** The sender's ID. */
    senderId: string;
    /** Whether the room knows the sender, so that their profile can show. */
    canViewSender: boolean;
    /** The sender's avatar, when they have one. */
    senderAvatarUrl?: string;
    /** When the message was sent. */
    dateLabel: string;
    /** The link to the message, or `#` without one. */
    dateHref: string;
}

/**
 * The sender and the date of a message, as the top bar of a media viewer shows them.
 *
 * @param mxEvent - The message.
 * @param permalinkCreator - Creates the link to the message that the date opens.
 */
export function getLightboxSender(mxEvent: MatrixEvent, permalinkCreator?: RoomPermalinkCreator): LightboxSender {
    const sender = mxEvent.sender;
    const senderId = mxEvent.getSender() ?? "";
    const avatarMxc = sender?.getMxcAvatarUrl();
    const eventId = mxEvent.getId();

    return {
        senderName: sender?.name ?? senderId,
        senderId,
        canViewSender: !!sender,
        senderAvatarUrl: avatarMxc
            ? (mediaFromMxc(avatarMxc).getThumbnailOfSourceHttp(AVATAR_SIZE, AVATAR_SIZE, "crop") ?? undefined)
            : undefined,
        dateLabel: formatFullDate(new Date(mxEvent.getTs()), SettingsStore.getValue("showTwelveHourTimestamps"), false),
        dateHref: (eventId && permalinkCreator?.forEvent(eventId)) || "#",
    };
}

/**
 * Shows the profile of a message's sender.
 *
 * @returns Whether the profile shows, which it doesn't when the room doesn't know the sender.
 */
export function showSenderProfile(mxEvent: MatrixEvent): boolean {
    const member = mxEvent.sender;
    if (!member) return false;
    dis.dispatch<ViewUserPayload>({ action: Action.ViewUser, member });
    return true;
}

/** Shows a message in its room, highlighted. */
export function showMessageInRoom(mxEvent: MatrixEvent): void {
    dis.dispatch<ViewRoomPayload>({
        action: Action.ViewRoom,
        event_id: mxEvent.getId(),
        highlighted: true,
        room_id: mxEvent.getRoomId(),
    });
}

/**
 * Asks a module whether the user may save the file of a message, see {@link checkMediaSavingAllowed}.
 *
 * @returns Whether the file can be saved once the module answers, or `undefined` when no module decides.
 */
export function checkCanSave(mxEvent: MatrixEvent): Promise<boolean> | undefined {
    return checkMediaSavingAllowed(mxEvent)?.then((allowed) => allowed && MediaEventHelper.isEligible(mxEvent));
}
