/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { type Room } from "matrix-js-sdk/src/matrix";
import { ChatWallpaperView, useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import { ChatWallpaperViewModel } from "../../viewmodels/telement/room/ChatWallpaperViewModel";

interface ChatWallpaperProps {
    /** The room whose timeline the wallpaper is behind. */
    room: Room;
    /** The thread whose timeline it is behind, or nothing for the room's own timeline. */
    threadId?: string;
}

/**
 * The chosen chat wallpaper behind a timeline, as the first child of the timeline's container (_ChatWallpaper.pcss).
 * Give it a key of the room and thread, as its view model follows the timeline it was made for.
 */
export function ChatWallpaper({ room, threadId }: Readonly<ChatWallpaperProps>): JSX.Element {
    const vm = useCreateAutoDisposedViewModel(() => new ChatWallpaperViewModel({ room, threadId }));
    return <ChatWallpaperView vm={vm} />;
}
