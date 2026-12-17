/*
 * Copyright 2025 New Vector Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import { composeStories } from "@storybook/react-vite";
import { render } from "@test-utils";
import React from "react";
import userEvent from "@testing-library/user-event";
import { fn } from "storybook/test";
import { describe, it, expect } from "vitest";
import { userEvent as pointer } from "vitest/browser";
// The disabled look needs Compound's icon button styles and Telement's colors
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "@vector-im/compound-web/dist/style.css";
import "../../telement/tokens.css";

import * as stories from "./PlayPauseButton.stories.tsx";
import { tokenColor } from "../../test/utils/styles";

const { Default, Playing, Disabled } = composeStories(stories);

describe("PlayPauseButton", () => {
    it("renders the button in default state", () => {
        const { container } = render(<Default />);
        expect(container).toMatchSnapshot();
    });

    it("renders the button in playing state", () => {
        const { container } = render(<Playing />);
        expect(container).toMatchSnapshot();
    });

    it("renders the button in disabled state", () => {
        const { container } = render(<Disabled />);
        expect(container).toMatchSnapshot();
    });

    it("calls togglePlay when clicked", async () => {
        const user = userEvent.setup();
        const togglePlay = fn();

        const { getByRole } = render(<Default togglePlay={togglePlay} />);
        await user.click(getByRole("button"));
        expect(togglePlay).toHaveBeenCalled();
    });

    it("preserves consumer class names alongside shared styles", () => {
        const { getByRole } = render(<Default className="custom-play-pause-button" />);
        const button = getByRole("button");

        expect(button).toHaveClass("custom-play-pause-button");
        expect(button.className).toContain("PlayPauseButton-module_button");
    });

    it("fades a disabled button as a whole, keeping its glyph's color and its fill when pointed at", async () => {
        const { getByRole } = render(<Disabled />);
        const button = getByRole("button");
        const fill = getComputedStyle(button).backgroundColor;

        expect(getComputedStyle(button).opacity).toBe("0.5");
        expect(getComputedStyle(button.querySelector("svg")!).color).toBe(tokenColor("--tl-color-on-media-play"));

        await pointer.hover(button);
        expect(getComputedStyle(button).backgroundColor).toBe(fill);
    });
});
