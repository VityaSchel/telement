/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ReactNode } from "react";

import { _t } from "../../languageHandler";
import { type Tab } from "../../components/structures/TabbedView";

/**
 * A settings dialog's title, "<name>: <tab>" with the name in the stronger weight, as the user settings dialog titles
 * itself "Settings: <tab>". When the active tab isn't available, TabbedView shows none and the title is the name alone.
 */
export function settingsDialogTitle(name: string, activeTab?: Tab<string>): ReactNode {
    if (!activeTab) return name;
    return _t(
        "telement|room_settings|dialog_title",
        { roomName: name, tabName: _t(activeTab.label) },
        { strong: (sub) => <span className="mx_RoomSettingsDialog_title_strong">{sub}</span> },
    );
}
