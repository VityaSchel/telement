/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "../tokens.css";

import { render, screen } from "@test-utils";
import { SettingsStoryCard } from "./SettingsStoryCard";
import { tokenColor } from "../../test/utils/styles";

describe("SettingsStoryCard", () => {
    afterEach(() => {
        document.body.classList.remove("cpd-theme-dark");
    });

    it("draws the app's settings pane and card colors in dark themes", () => {
        document.body.classList.add("cpd-theme-dark");
        render(<SettingsStoryCard>Notifications</SettingsStoryCard>);
        const card = screen.getByTestId("card");

        expect(getComputedStyle(card.parentElement!).backgroundColor).toBe(
            tokenColor("--cpd-color-theme-bg", document.body, "backgroundColor"),
        );
        expect(getComputedStyle(card).backgroundColor).toBe(
            tokenColor("--cpd-color-bg-canvas-default-level-1", document.body, "backgroundColor"),
        );
    });
});
