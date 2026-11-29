/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { BaseViewModel, type ComposerDrawerViewSnapshot } from "@element-hq/web-shared-components";

import { _t } from "../../../languageHandler";

const EMOJI_TAB = "emoji";

/**
 * View model of the composer's drawer. Its only tab so far is Emoji; Telement's own Stickers tab comes next.
 */
export class ComposerDrawerViewModel extends BaseViewModel<ComposerDrawerViewSnapshot, Record<string, never>> {
    public constructor() {
        super({}, { tabs: [{ id: EMOJI_TAB, label: _t("common|emoji") }], activeTab: EMOJI_TAB });
    }
}
