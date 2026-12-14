/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { render, screen } from "@test-utils";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { userEvent as keyboard } from "vitest/browser";
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";

import { ViewerSender, type ViewerSenderProps } from "./ViewerSender";

function renderSender(props: Partial<ViewerSenderProps> = {}): ViewerSenderProps {
    const all: ViewerSenderProps = {
        senderName: "Alice",
        senderId: "@alice:example.org",
        canViewSender: true,
        dateLabel: "Thu, Nov 12, 2026, 10:42 AM",
        dateHref: "https://matrix.to/#/!room:example.org/$event",
        onSenderClick: vi.fn(),
        onDateClick: vi.fn((event) => event.preventDefault()),
        ...props,
    };
    render(<ViewerSender {...all} />);
    return all;
}

describe("ViewerSender", () => {
    it("shows the sender's name over the date, which links to the message", async () => {
        const props = renderSender();

        expect(screen.getByText("Alice")).toBeInTheDocument();
        const date = screen.getByRole("link", { name: "Thu, Nov 12, 2026, 10:42 AM" });
        expect(date).toHaveAttribute("href", props.dateHref);
        await userEvent.click(date);
        expect(props.onDateClick).toHaveBeenCalled();
    });

    it("opens the sender's profile from their avatar where it can", async () => {
        const props = renderSender();

        await userEvent.click(screen.getByRole("button"));
        expect(props.onSenderClick).toHaveBeenCalled();
    });

    it("rings the avatar focused from the keyboard 1px outside it, as the app's other focus rings", async () => {
        renderSender();
        const avatar = screen.getByRole("button", { name: "View profile" });

        await keyboard.tab();

        expect(avatar.matches(":focus-visible")).toBe(true);
        const style = getComputedStyle(avatar);
        expect([style.outlineStyle, style.outlineWidth, style.outlineOffset]).toEqual(["solid", "2px", "1px"]);
    });

    it("shows the avatar alone where the profile can't open, and no date without one", () => {
        renderSender({ canViewSender: false, dateLabel: undefined });

        expect(screen.queryByRole("button")).not.toBeInTheDocument();
        expect(screen.queryByRole("link")).not.toBeInTheDocument();
        expect(screen.getByText("Alice")).toBeInTheDocument();
    });
});
