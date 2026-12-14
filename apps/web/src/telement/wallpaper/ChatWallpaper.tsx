/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { ChatWallpaperView, useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import {
    ChatWallpaperViewModel,
    type ChatWallpaperViewModelProps,
} from "../../viewmodels/telement/wallpaper/ChatWallpaperViewModel";

/**
 * The chosen chat wallpaper behind a timeline, as the first child of the timeline's container (_ChatWallpaper.pcss).
 * Give it a key of the room and thread, as its view model follows the timeline it was made for.
 */
export function ChatWallpaper(props: Readonly<ChatWallpaperViewModelProps>): JSX.Element {
    const vm = useCreateAutoDisposedViewModel(() => new ChatWallpaperViewModel(props));
    return <ChatWallpaperView vm={vm} />;
}
