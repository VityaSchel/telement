/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { describe, expect, it } from "vitest";
import { composeStories } from "@storybook/react-vite";
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "../../../tokens.css";

import { act, render, screen } from "@test-utils";
import { BaseViewModel } from "../../../../core/viewmodel/BaseViewModel";
import {
    VideoNoteQuoteView,
    type VideoNoteQuoteViewModel,
    type VideoNoteQuoteViewSnapshot,
} from "./VideoNoteQuoteView";
import * as stories from "./VideoNoteQuoteView.stories";

const { Default, WithoutThumbnail, InReplyQuote, InComposerReplyPreview } = composeStories(stories);

class TestVideoNoteQuoteViewModel
    extends BaseViewModel<VideoNoteQuoteViewSnapshot, undefined>
    implements VideoNoteQuoteViewModel
{
    public constructor(snapshot: VideoNoteQuoteViewSnapshot) {
        super(undefined, snapshot);
    }

    public update(snapshot: Partial<VideoNoteQuoteViewSnapshot>): void {
        this.snapshot.merge(snapshot);
    }
}

function thumbnail(): HTMLElement {
    return screen.getByTestId("video-note-quote-thumbnail");
}

function verticalCenter(element: Element): number {
    const box = element.getBoundingClientRect();
    return (box.top + box.bottom) / 2;
}

describe("VideoNoteQuoteView", () => {
    it("draws the note's still in a 30px circle", () => {
        render(<Default />);
        const box = thumbnail().getBoundingClientRect();
        const image = thumbnail().querySelector("img")!;

        expect([box.width, box.height]).toEqual([30, 30]);
        expect(getComputedStyle(thumbnail()).borderRadius).toBe("50%");
        expect(getComputedStyle(thumbnail()).overflow).toBe("hidden");
        expect(image.getAttribute("src")).toContain("element");
        expect(getComputedStyle(image).objectFit).toBe("cover");
        expect([image.getBoundingClientRect().width, image.getBoundingClientRect().height]).toEqual([30, 30]);
    });

    it("writes the label 8px after the circle, centered on it", () => {
        render(<Default />);
        const label = screen.getByText("Video message");

        expect(label.getBoundingClientRect().left - thumbnail().getBoundingClientRect().right).toBe(8);
        expect(Math.abs(verticalCenter(label) - verticalCenter(thumbnail()))).toBeLessThanOrEqual(0.5);
    });

    it("keeps the still from screen readers, which read the label", () => {
        const { container } = render(<Default />);

        expect(thumbnail()).toHaveAttribute("aria-hidden", "true");
        expect(thumbnail().querySelector("img")).toHaveAttribute("alt", "");
        expect(container.textContent).toBe("Video message");
    });

    it("draws a plain circle of the same size without a still", () => {
        render(<WithoutThumbnail />);
        const box = thumbnail().getBoundingClientRect();

        expect(thumbnail().querySelector("img")).toBeNull();
        expect([box.width, box.height]).toEqual([30, 30]);
        expect(getComputedStyle(thumbnail()).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    });

    it("shows the still once the view model has it", () => {
        const vm = new TestVideoNoteQuoteViewModel({ label: "Video message" });
        render(<VideoNoteQuoteView vm={vm} />);
        expect(thumbnail().querySelector("img")).toBeNull();

        act(() => vm.update({ thumbnailSrc: "blob:still" }));

        expect(thumbnail().querySelector("img")).toHaveAttribute("src", "blob:still");
    });

    it("ends the label in an ellipsis where the quote is too narrow, keeping the whole circle", () => {
        const vm = new TestVideoNoteQuoteViewModel({ label: "Video message" });
        render(
            <div style={{ width: 70 }}>
                <VideoNoteQuoteView vm={vm} />
            </div>,
        );
        const label = screen.getByText("Video message");

        expect(thumbnail().getBoundingClientRect().width).toBe(30);
        expect(getComputedStyle(label).textOverflow).toBe("ellipsis");
        expect(label.scrollWidth).toBeGreaterThan(label.clientWidth);
        expect(label.getBoundingClientRect().right).toBeLessThanOrEqual(
            thumbnail().getBoundingClientRect().left + 70 + 0.5,
        );
    });

    it.each([
        ["a message's reply quote, under the sender", InReplyQuote],
        ["the composer's reply preview", InComposerReplyPreview],
    ])("shows the whole circle and the label on one row in %s", (_name, Story) => {
        render(<Story />);
        const body = screen.getByTestId("reply-tile-body");
        const label = screen.getByText("Video message");

        expect(thumbnail().getBoundingClientRect().height).toBe(30);
        expect(body.getBoundingClientRect().height).toBeGreaterThanOrEqual(30);
        expect(body.getBoundingClientRect().top).toBeLessThanOrEqual(thumbnail().getBoundingClientRect().top);
        expect(body.getBoundingClientRect().bottom).toBeGreaterThanOrEqual(thumbnail().getBoundingClientRect().bottom);
        expect(Math.abs(verticalCenter(label) - verticalCenter(thumbnail()))).toBeLessThanOrEqual(0.5);
        expect(label.getBoundingClientRect().left).toBeGreaterThan(thumbnail().getBoundingClientRect().right);
    });

    it("sits under the sender's row in a message's reply quote, its circle under the avatar", () => {
        render(<InReplyQuote />);
        const sender = screen.getByTestId("reply-tile-sender");

        expect(thumbnail().getBoundingClientRect().top).toBeGreaterThanOrEqual(sender.getBoundingClientRect().bottom);
        expect(thumbnail().getBoundingClientRect().left).toBe(sender.getBoundingClientRect().left);
    });

    it("has no sender's row of its own in the composer's reply preview", () => {
        render(<InComposerReplyPreview />);

        expect(screen.queryByTestId("reply-tile-sender")).toBeNull();
    });
});
