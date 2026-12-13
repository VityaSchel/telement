/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { useCallback, useSyncExternalStore } from "react";

import SettingsStore from "../../settings/SettingsStore";
import { SettingLevel } from "../../settings/SettingLevel";
import RightPanelStore from "../../stores/right-panel/RightPanelStore";
import { RightPanelPhases } from "../../stores/right-panel/RightPanelStorePhases";
import { UPDATE_EVENT } from "../../stores/AsyncStore";

/**
 * Opens the docked drawer in a room's right panel, in place of the pane it shows, as the panel shows one at a time.
 */
export function openComposerDrawerPane(roomId: string): void {
    RightPanelStore.instance.setCard({ phase: RightPanelPhases.ComposerDrawer }, true, roomId);
}

/**
 * Closes the docked drawer, and with it the room's right panel, if it shows it.
 */
export function closeComposerDrawerPane(roomId: string): void {
    if (RightPanelStore.instance.isComposerDrawerOpen(roomId)) RightPanelStore.instance.hide(roomId);
}

/**
 * Docks the drawer and opens it in the room's right panel, where it then opens from the composer's button.
 */
export async function dockComposerDrawer(roomId: string): Promise<void> {
    await SettingsStore.setValue("ComposerDrawer.docked", null, SettingLevel.DEVICE, true);
    openComposerDrawerPane(roomId);
}

/**
 * Closes the docked drawer and shows it above the composer again from then on.
 */
export async function undockComposerDrawer(roomId: string): Promise<void> {
    closeComposerDrawerPane(roomId);
    await SettingsStore.setValue("ComposerDrawer.docked", null, SettingLevel.DEVICE, false);
}

/**
 * Whether a room's right panel shows its composer's docked drawer, following the panel as it changes.
 */
export function useComposerDrawerPaneOpen(roomId: string): boolean {
    const subscribe = useCallback((onChange: () => void) => {
        RightPanelStore.instance.on(UPDATE_EVENT, onChange);
        return () => void RightPanelStore.instance.off(UPDATE_EVENT, onChange);
    }, []);
    return useSyncExternalStore(subscribe, () => RightPanelStore.instance.isComposerDrawerOpen(roomId));
}
