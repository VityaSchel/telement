/*
 * Copyright (c) 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */
import React from "react";
import { render, screen } from "@test-utils";
import { describe, it, expect } from "vitest";
import { composeStories } from "@storybook/react-vite";
import { userEvent } from "vitest/browser";
import { fn } from "storybook/test";
// CSS is crucial for this component to work because compound uses CSS to hide a tooltip that
// otherwise blocks click to it.
import "@vector-im/compound-web/dist/style.css";

import * as stories from "./UploadButton.stories.tsx";

const { Default, WithOneOption } = composeStories(stories);

describe("UploadButton", () => {
    it("renders a default button", () => {
        const { container } = render(<Default />);
        expect(container).toMatchSnapshot();
    });
    it("is named by its tooltip alone, without the browser's own tooltip", () => {
        const { getByRole } = render(<Default />);

        const button = getByRole("button", { name: "Attachment" });
        expect(button).not.toHaveAttribute("title");
        expect(document.getElementById(button.getAttribute("aria-labelledby")!)).toHaveTextContent("Attachment");
    });
    it("will provide one option when only one is available", async () => {
        userEvent.setup();
        const onUploadOptionSelected = fn();
        const { getByRole } = render(<WithOneOption onUploadOptionSelected={onUploadOptionSelected} />);
        await userEvent.click(getByRole("button", { name: "Attachment" }));
        expect(onUploadOptionSelected).toHaveBeenCalledWith("local");
    });
    it("can open the menu and select an option", async () => {
        const onUploadOptionSelected = fn();
        const { container, getByRole } = render(<Default onUploadOptionSelected={onUploadOptionSelected} />);
        await userEvent.click(getByRole("button", { name: "Attachment" }));
        expect(container).toMatchSnapshot();
        await userEvent.click(screen.getByRole("menuitem", { name: "Fun Button" }));
        expect(onUploadOptionSelected).toHaveBeenCalledWith("fun");
    });
    it("centers the menu on the button unless asked to line it up with the button's start", async () => {
        const { rerender } = render(<Default />);
        const button = screen.getByRole("button", { name: "Attachment" });

        await userEvent.click(button);
        expect(await screen.findByRole("menu")).toHaveAttribute("data-align", "center");
        await userEvent.keyboard("[Escape]");

        rerender(<Default menuAlign="start" />);
        await userEvent.click(button);
        expect(await screen.findByRole("menu")).toHaveAttribute("data-align", "start");
        await expect
            .poll(() => screen.getByRole("menu").getBoundingClientRect().left)
            .toBe(button.getBoundingClientRect().left);
    });
    it("can ctrl click to get the first option", async () => {
        userEvent.setup();
        const onUploadOptionSelected = fn();
        const { getByRole } = render(<Default onUploadOptionSelected={onUploadOptionSelected} />);
        await userEvent.keyboard("[ControlLeft>]");
        await userEvent.click(getByRole("button", { name: "Attachment" }));
        expect(onUploadOptionSelected).toHaveBeenCalledWith("local");
    });
});
