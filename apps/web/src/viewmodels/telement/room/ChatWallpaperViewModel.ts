/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    EventStatus,
    EventType,
    M_POLL_START,
    type MatrixEvent,
    RelationType,
    type Room,
    RoomEvent,
} from "matrix-js-sdk/src/matrix";
import {
    BaseViewModel,
    type ChatWallpaperPresetId,
    type ChatWallpaperViewModel as ChatWallpaperViewModelInterface,
    type ChatWallpaperViewSnapshot,
    isChatWallpaperPresetId,
} from "@element-hq/web-shared-components";

import SettingsStore from "../../../settings/SettingsStore";
import { Layout } from "../../../settings/enums/Layout";
import { CHAT_WALLPAPER_PATTERN_URL } from "../../../telement/wallpaper/patternUrl";

export interface ChatWallpaperViewModelProps {
    /** The room whose timeline the wallpaper is behind. */
    room: Room;
    /** The thread whose timeline it is behind, or nothing for the room's own timeline. */
    threadId?: string;
}

/**
 * The wallpaper chosen in Settings › Appearance. It is drawn only in the bubble layout: in the modern and IRC layouts
 * messages have no bubbles to keep them readable on it.
 */
function getPreset(): ChatWallpaperPresetId {
    const preset = SettingsStore.getValue("ChatWallpaper.preset");
    if (SettingsStore.getValue("layout") !== Layout.Bubble || !isChatWallpaperPresetId(preset)) return "none";
    return preset;
}

/** Whether a new local echo is a message you sent: not a reaction, a redaction, an edit or anything else. */
function isNewMessage(event: MatrixEvent): boolean {
    const type = event.getType();
    const isMessage = type === EventType.RoomMessage || type === EventType.Sticker || M_POLL_START.matches(type);
    return isMessage && !event.isRelation(RelationType.Replace);
}

function prefersReducedMotion(): boolean {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * View model of the wallpaper behind a room's or a thread's timeline. Its gradient moves one step each time you send a
 * message in that timeline, as Telegram's does, unless motion is reduced.
 */
export class ChatWallpaperViewModel
    extends BaseViewModel<ChatWallpaperViewSnapshot, ChatWallpaperViewModelProps>
    implements ChatWallpaperViewModelInterface
{
    public constructor(props: ChatWallpaperViewModelProps) {
        super(props, { preset: getPreset(), step: 0, patternUrl: CHAT_WALLPAPER_PATTERN_URL });

        for (const setting of ["ChatWallpaper.preset", "layout"] as const) {
            const watcher = SettingsStore.watchSetting(setting, null, this.onSettingChange);
            this.disposables.track(() => SettingsStore.unwatchSetting(watcher));
        }
        props.room.on(RoomEvent.LocalEchoUpdated, this.onLocalEchoUpdated);
        this.disposables.track(() => props.room.off(RoomEvent.LocalEchoUpdated, this.onLocalEchoUpdated));
    }

    private onSettingChange = (): void => {
        this.snapshot.merge({ preset: getPreset() });
    };

    /** A local echo is new when it has no former ID or status: later updates are its sending going on. */
    private onLocalEchoUpdated = (
        event: MatrixEvent,
        _room: Room,
        oldEventId?: string,
        oldStatus?: EventStatus | null,
    ): void => {
        if (oldEventId !== undefined || oldStatus !== undefined) return;
        if (event.status !== EventStatus.SENDING || !isNewMessage(event)) return;
        if (event.threadRootId !== this.props.threadId || prefersReducedMotion()) return;
        this.snapshot.merge({ step: this.snapshot.current.step + 1 });
    };
}
