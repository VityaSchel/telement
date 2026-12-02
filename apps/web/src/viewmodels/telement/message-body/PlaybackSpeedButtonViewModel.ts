/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import {
    BaseViewModel,
    type PlaybackSpeedButtonViewModel as PlaybackSpeedButtonViewModelInterface,
    type PlaybackSpeedButtonViewSnapshot,
} from "@element-hq/web-shared-components";

import { cyclePlaybackSpeed, getPlaybackSpeed, watchPlaybackSpeed } from "../../../telement/media/playbackSpeed";

/**
 * View model for the playback speed pill of a voice message: the speed voice and video messages play at on this
 * device, which a click on any of their pills moves to the next one.
 */
export class PlaybackSpeedButtonViewModel
    extends BaseViewModel<PlaybackSpeedButtonViewSnapshot, Record<string, never>>
    implements PlaybackSpeedButtonViewModelInterface
{
    public constructor() {
        super({}, { speed: getPlaybackSpeed() });
        this.disposables.track(watchPlaybackSpeed((speed) => this.snapshot.merge({ speed })));
    }

    public onClick = (): void => {
        void cyclePlaybackSpeed();
    };
}
