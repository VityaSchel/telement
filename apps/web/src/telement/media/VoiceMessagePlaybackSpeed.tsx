/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { PlaybackSpeedButtonView, useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import { PlaybackSpeedButtonViewModel } from "../../viewmodels/telement/message-body/PlaybackSpeedButtonViewModel";

/**
 * The pill beside a voice message's length with the speed voice and video messages play at, which a click changes.
 */
export function VoiceMessagePlaybackSpeed(): JSX.Element {
    const vm = useCreateAutoDisposedViewModel(() => new PlaybackSpeedButtonViewModel());
    return <PlaybackSpeedButtonView vm={vm} className="mx_VoiceMessagePlaybackSpeed" />;
}
