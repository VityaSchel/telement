/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { render, waitFor } from "@test-utils";
import { describe, expect, it } from "vitest";

import videoSticker from "../../../../static/videoSticker.webm?inline";
import videoStickerStill from "../../../../static/videoStickerStill.webp?inline";
import { StickerImage, type StickerAnimation, type StickerItem } from "./StickerImage";
import { emojiImage } from "../stickers-mock";

const VIDEO: StickerItem = { id: "ball", src: videoSticker, stillSrc: videoStickerStill, video: true, label: "⚽" };

function renderSticker(sticker: StickerItem, animation: StickerAnimation, active = false): HTMLElement {
    return render(
        <div style={{ inlineSize: 120, blockSize: 120 }}>
            <StickerImage sticker={sticker} animation={animation} active={active} />
        </div>,
    ).container;
}

describe("StickerImage", () => {
    it("shows a still sticker's image, and an animated one's image or still as it is told", () => {
        const still = { id: "cat", src: emojiImage("😺"), label: "😺" };
        const animated = { id: "party", src: emojiImage("🎉"), stillSrc: emojiImage("🎊"), label: "🎉" };

        expect(renderSticker(still, "still").querySelector("img")).toHaveAttribute("src", still.src);
        expect(renderSticker(animated, "loop").querySelector("img")).toHaveAttribute("src", animated.src);
        expect(renderSticker(animated, "hover").querySelector("img")).toHaveAttribute("src", animated.stillSrc);
        expect(renderSticker(animated, "hover", true).querySelector("img")).toHaveAttribute("src", animated.src);
        expect(renderSticker(animated, "still", true).querySelector("img")).toHaveAttribute("src", animated.stillSrc);
    });

    it("loops a video sticker in a muted, hidden video, fitted into its box, which plays while on screen", async () => {
        const container = renderSticker(VIDEO, "loop");

        const video = container.querySelector("video")!;
        expect(video).toHaveAttribute("src", VIDEO.src);
        expect(video).toHaveAttribute("poster", VIDEO.stillSrc);
        expect(video).toHaveAttribute("aria-hidden", "true");
        expect([video.muted, video.loop, video.controls]).toEqual([true, true, false]);
        expect(getComputedStyle(video).objectFit).toBe("contain");
        await waitFor(() => expect(video.paused).toBe(false));
        expect(container.querySelector("img")).toBeNull();
    });

    it("plays a video sticker's new file, as one made ready replaces the file picked", async () => {
        const { rerender, container } = render(<StickerImage sticker={VIDEO} animation="loop" />);
        const video = container.querySelector("video")!;
        await waitFor(() => expect(video.paused).toBe(false));

        rerender(<StickerImage sticker={{ ...VIDEO, src: `${VIDEO.src}#again` }} animation="loop" />);

        expect(video.getAttribute("src")).toContain("#again");
        await waitFor(() => expect(video.paused).toBe(false));
    });

    it("shows a video sticker's still, playing the video only while hovered, as it is told", async () => {
        expect(renderSticker(VIDEO, "hover").querySelector("img")).toHaveAttribute("src", VIDEO.stillSrc);
        expect(renderSticker(VIDEO, "still", true).querySelector("img")).toHaveAttribute("src", VIDEO.stillSrc);
        expect(renderSticker(VIDEO, "still").querySelector("video")).toBeNull();

        const video = renderSticker(VIDEO, "hover", true).querySelector("video")!;
        await waitFor(() => expect(video.paused).toBe(false));
    });

    it("shows a video sticker without a still as its video's first frame, paused", async () => {
        const container = renderSticker({ ...VIDEO, stillSrc: undefined }, "still");

        const video = container.querySelector("video")!;
        await waitFor(() => expect(video.readyState).toBeGreaterThanOrEqual(HTMLMediaElement.HAVE_CURRENT_DATA));
        expect(video.paused).toBe(true);
        expect(video.currentTime).toBe(0);
    });

    it("pauses a video sticker while it is scrolled out of view, and plays it once back", async () => {
        const { container } = render(
            <div data-testid="scroller" style={{ blockSize: 100, overflow: "auto" }}>
                <div style={{ blockSize: 400 }} />
                <div style={{ inlineSize: 100, blockSize: 100 }}>
                    <StickerImage sticker={VIDEO} animation="loop" />
                </div>
            </div>,
        );
        const scroller = container.firstElementChild!;
        const video = container.querySelector("video")!;
        await waitFor(() => expect(video.readyState).toBeGreaterThanOrEqual(HTMLMediaElement.HAVE_CURRENT_DATA));
        expect(video.paused).toBe(true);

        scroller.scrollTop = 400;

        await waitFor(() => expect(video.paused).toBe(false));
        scroller.scrollTop = 0;
        await waitFor(() => expect(video.paused).toBe(true));
    });
});
