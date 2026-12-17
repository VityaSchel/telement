/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode } from "react";

/**
 * A settings card on the settings pane, drawn as the app's settingsGroupCard (_common.pcss), for the stories and tests
 * of the settings rows.
 */
export function SettingsStoryCard({ children }: { children: ReactNode }): JSX.Element {
    return (
        <div style={{ padding: "var(--cpd-space-4x)", backgroundColor: "var(--tl-color-bg-settings-pane)" }}>
            <style>
                {`
                    [data-testid="card"]:has(> [data-settings-row]:first-child) {
                        padding-top: var(--tl-inset-menu) !important;
                    }
                    [data-testid="card"]:has(> [data-settings-row]:last-child) {
                        padding-bottom: var(--tl-inset-menu) !important;
                    }
                `}
            </style>
            <div
                data-testid="card"
                style={{
                    display: "grid",
                    // As the app's card: a row's long value ends in an ellipsis instead of widening the card
                    gridTemplateColumns: "minmax(0, 1fr)",
                    gap: "var(--cpd-space-4x)",
                    width: 480,
                    boxSizing: "border-box",
                    padding: "var(--cpd-space-3x) var(--cpd-space-4x)",
                    borderRadius: "var(--tl-radius-bubble)",
                    backgroundColor: "var(--tl-color-bg-settings-card)",
                }}
            >
                {children}
            </div>
        </div>
    );
}
