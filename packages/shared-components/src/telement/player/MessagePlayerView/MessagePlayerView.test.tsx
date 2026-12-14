/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { composeStories } from "@storybook/react-vite";
import { fireEvent, render, screen, within } from "@test-utils";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import * as stories from "./MessagePlayerView.stories";
import { formatPlayerSpeed } from "./MessagePlayerView";

const { Playing, PausedFaster, LongName } = composeStories(stories);

describe("MessagePlayerView", () => {
    it("shows who sent the message that plays, what it is and how far it has played", () => {
        render(<Playing />);
        const pane = screen.getByRole("region", { name: "Player" });
        expect(pane.textContent).toBe("LeoVoice message0:061x");
        expect(screen.getByRole("button", { name: "Pause" })).toBeVisible();
        expect(screen.getByRole("slider", { name: "Position" })).toHaveValue("400");
        expect(screen.getByRole("button", { name: "Playback speed: 1x" })).toHaveTextContent("1x");
    });

    it("plays, steps, opens the message, seeks and closes", async () => {
        const user = userEvent.setup();
        render(<Playing />);

        await user.click(screen.getByRole("button", { name: "Pause" }));
        expect(Playing.args.togglePlay).toHaveBeenCalled();
        expect(screen.getByRole("button", { name: "Play" })).toBeVisible();
        await user.click(screen.getByRole("button", { name: "Previous message" }));
        expect(Playing.args.previous).toHaveBeenCalled();
        await user.click(screen.getByRole("button", { name: "Next message" }));
        expect(Playing.args.next).toHaveBeenCalled();
        await user.click(screen.getByRole("button", { name: /^Leo/ }));
        expect(Playing.args.openMessage).toHaveBeenCalled();
        fireEvent.change(screen.getByRole("slider", { name: "Position" }), { target: { value: "250" } });
        expect(Playing.args.seek).toHaveBeenCalledWith(0.25);
        await user.click(screen.getByRole("button", { name: "Close player" }));
        expect(Playing.args.close).toHaveBeenCalled();
    });

    it("can't step past the first or last message of the chat", () => {
        render(<PausedFaster />);
        expect(screen.getByRole("button", { name: "Next message" })).toBeDisabled();
        const { container } = render(<LongName />);
        expect(within(container).getByRole("button", { name: "Previous message" })).toBeDisabled();
    });

    it("changes the speed from Telegram's menu, a slider and Set to default", async () => {
        const user = userEvent.setup();
        render(<PausedFaster />);

        await user.click(screen.getByRole("button", { name: "Playback speed: 1.5x" }));
        const menu = screen.getByRole("dialog", { name: "Playback speed" });
        const slider = screen.getByRole("slider", { name: "1.5x" });
        expect(slider).toHaveFocus();
        fireEvent.change(slider, { target: { value: "2.3" } });
        expect(PausedFaster.args.setSpeed).toHaveBeenCalledWith(2.3);
        expect(screen.getByRole("button", { name: "Playback speed: 2.3x" })).toBeVisible();

        await user.click(screen.getByRole("button", { name: "Set to default" }));
        expect(PausedFaster.args.setSpeed).toHaveBeenLastCalledWith(1);
        expect(menu).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Playback speed: 1x" })).toBeVisible();
    });

    it("closes the speed menu with Escape or a press outside", async () => {
        const user = userEvent.setup();
        render(<Playing />);
        await user.click(screen.getByRole("button", { name: "Playback speed: 1x" }));
        await user.keyboard("{Escape}");
        expect(screen.queryByRole("dialog", { name: "Playback speed" })).toBeNull();

        await user.click(screen.getByRole("button", { name: "Playback speed: 1x" }));
        await user.click(screen.getByRole("region", { name: "Player" }));
        expect(screen.queryByRole("dialog", { name: "Playback speed" })).toBeNull();
    });

    it("writes speeds as Telegram does", () => {
        expect([0.2, 1, 1.5, 2.5, 1.2000000000000002].map(formatPlayerSpeed)).toEqual([
            "0.2x",
            "1x",
            "1.5x",
            "2.5x",
            "1.2x",
        ]);
    });
});
