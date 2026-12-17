/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { composeStories } from "@storybook/react-vite";
import type { CDPSession } from "@vitest/browser-playwright";
import { fireEvent, render, screen } from "@test-utils";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { cdp, commands, userEvent } from "vitest/browser";
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "../../../tokens.css";

import * as stories from "./VideoNoteBodyView.stories";
import styles from "./VideoNoteBodyView.module.css";
import {
    VideoNoteBodyView,
    VideoNoteBodyViewState,
    VideoNotePlaybackState,
    VideoNoteCorner,
    type VideoNoteBodyViewActions,
    type VideoNoteBodyViewModel,
    type VideoNoteBodyViewSnapshot,
} from "./VideoNoteBodyView";
import { VideoNoteSlotView } from "./VideoNoteSlotView";
import { TestViewModel } from "../../../../test/utils/TestViewModel";

const { Preview, Looping, Small, Playing, Paused, Floating, Uploading, Hidden, Loading, ErrorState } =
    composeStories(stories);

class TestVideoNoteViewModel extends TestViewModel<VideoNoteBodyViewSnapshot> implements VideoNoteBodyViewModel {
    public readonly onPreviewClick = vi.fn<VideoNoteBodyViewActions["onPreviewClick"]>();
    public readonly onToggle = vi.fn<VideoNoteBodyViewActions["onToggle"]>();
    public readonly onTimeUpdate = vi.fn<VideoNoteBodyViewActions["onTimeUpdate"]>();
    public readonly onEnded = vi.fn<VideoNoteBodyViewActions["onEnded"]>();
    public readonly onCancelUpload = vi.fn<VideoNoteBodyViewActions["onCancelUpload"]>();
    public readonly onVisibilityChange = vi.fn<VideoNoteBodyViewActions["onVisibilityChange"]>();
    public readonly onHoverChange = vi.fn<VideoNoteBodyViewActions["onHoverChange"]>();
    public readonly onFloatingCornerChange = vi.fn<VideoNoteBodyViewActions["onFloatingCornerChange"]>();
    public readonly onStop = vi.fn<VideoNoteBodyViewActions["onStop"]>();
}

const readySnapshot: VideoNoteBodyViewSnapshot = {
    state: VideoNoteBodyViewState.READY,
    diameter: 280,
    src: "https://example.org/note.mp4",
    poster: "https://example.org/note.jpg",
    loopPreview: true,
    playbackState: VideoNotePlaybackState.PREVIEW,
    progress: 0,
    durationLabel: "0:07",
    toggleLabel: "Play video message",
};

function getVideo(container: HTMLElement): HTMLVideoElement {
    return container.querySelector("video")!;
}

/** The red of the color the screen shows at a point of the page, from a picture of the screen. */
async function screenRed(x: number, y: number): Promise<number> {
    // The test runs in an iframe of the page that CDP takes a picture of, which may scale it
    const frame = window.frameElement!.getBoundingClientRect();
    const scale = frame.width / document.documentElement.clientWidth;
    const { data } = await (cdp() as CDPSession).send("Page.captureScreenshot", {
        format: "png",
        clip: { x: frame.x + Math.floor(x) * scale, y: frame.y + Math.floor(y) * scale, width: 1, height: 1, scale: 1 },
    });
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, 1, 1).data[0];
}

describe("VideoNoteBodyView", () => {
    let play: ReturnType<typeof vi.spyOn>;
    let pause: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
        pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each([
        ["preview", Preview],
        ["looping", Looping],
        ["small", Small],
        ["playing", Playing],
        ["paused", Paused],
        ["floating", Floating],
        ["uploading", Uploading],
        ["hidden", Hidden],
        ["error", ErrorState],
    ])("matches snapshot for %s story", (_name, Story) => {
        const { container } = render(<Story />);
        expect(container).toMatchSnapshot();
    });

    it("shows a spinner while it loads", () => {
        render(<Loading />);

        expect(screen.getByRole("progressbar", { name: "Loading…" })).toBeInTheDocument();
    });

    it("reveals hidden media through the preview button", () => {
        const vm = new TestVideoNoteViewModel({
            state: VideoNoteBodyViewState.HIDDEN,
            diameter: 280,
            hiddenButtonLabel: "Show video",
        });
        render(<VideoNoteBodyView vm={vm} />);

        fireEvent.click(screen.getByRole("button", { name: "Show video" }));

        expect(vm.onPreviewClick).toHaveBeenCalledTimes(1);
    });

    it("rings its preview button focused from the keyboard inside it, round, as the circle it fills clips it", async () => {
        const vm = new TestVideoNoteViewModel({
            state: VideoNoteBodyViewState.HIDDEN,
            diameter: 280,
            hiddenButtonLabel: "Show video",
        });
        render(<VideoNoteBodyView vm={vm} />);
        const button = screen.getByRole("button", { name: "Show video" });

        await userEvent.tab();

        expect(button.matches(":focus-visible")).toBe(true);
        const style = getComputedStyle(button);
        expect([style.outlineStyle, style.outlineWidth, style.outlineOffset, style.borderRadius]).toEqual([
            "solid",
            "2px",
            "-2px",
            "50%",
        ]);
    });

    it("loops silently in preview and toggles playback on click", () => {
        const vm = new TestVideoNoteViewModel(readySnapshot);
        const { container } = render(<VideoNoteBodyView vm={vm} />);
        const video = getVideo(container);

        expect(video.muted).toBe(true);
        expect(video.loop).toBe(true);
        expect(play).toHaveBeenCalled();
        expect(screen.getByText("0:07")).toBeInTheDocument();
        expect(container.querySelector("svg circle[pathLength]")).toBeNull();

        const toggle = screen.getByRole("button", { name: "Play video message" });
        expect(toggle).toHaveAttribute("aria-pressed", "false");
        fireEvent.click(toggle);
        expect(vm.onToggle).toHaveBeenCalledTimes(1);
    });

    it("stays still in preview when silent looping is off", () => {
        const vm = new TestVideoNoteViewModel({ ...readySnapshot, loopPreview: false });
        render(<VideoNoteBodyView vm={vm} />);

        expect(play).not.toHaveBeenCalled();
        expect(pause).toHaveBeenCalled();
    });

    it("restarts with sound when playback starts from the preview, then pauses", () => {
        const vm = new TestVideoNoteViewModel(readySnapshot);
        const { container } = render(<VideoNoteBodyView vm={vm} />);
        const video = getVideo(container);
        video.currentTime = 3;
        play.mockClear();

        vm.update({
            playbackState: VideoNotePlaybackState.PLAYING,
            progress: 0.25,
            toggleLabel: "Pause video message",
        });

        expect(video.muted).toBe(false);
        expect(video.loop).toBe(false);
        expect(video.currentTime).toBe(0);
        expect(play).toHaveBeenCalledTimes(1);
        expect(screen.getByRole("button", { name: "Pause video message" })).toHaveAttribute("aria-pressed", "true");
        expect(container.querySelector("svg circle[pathLength]")).toHaveAttribute("stroke-dashoffset", "0.75");

        video.currentTime = 2;
        vm.update({ playbackState: VideoNotePlaybackState.PAUSED, toggleLabel: "Play video message" });

        expect(pause).toHaveBeenCalled();
        expect(video.currentTime).toBe(2);
    });

    it("resumes from the current position after a pause", () => {
        const vm = new TestVideoNoteViewModel({ ...readySnapshot, playbackState: VideoNotePlaybackState.PAUSED });
        const { container } = render(<VideoNoteBodyView vm={vm} />);
        const video = getVideo(container);
        video.currentTime = 4;

        vm.update({ playbackState: VideoNotePlaybackState.PLAYING });

        expect(video.currentTime).toBe(4);
        expect(play).toHaveBeenCalled();
    });

    it("plays with sound at the chosen speed, keeping its pitch, and loops silently at its own", () => {
        const vm = new TestVideoNoteViewModel(readySnapshot);
        const { container } = render(<VideoNoteBodyView vm={vm} />);
        const video = getVideo(container);
        expect(video.playbackRate).toBe(1);

        vm.update({ playbackState: VideoNotePlaybackState.PLAYING, playbackSpeed: 1.5 });
        expect(video.playbackRate).toBe(1.5);
        expect(video.defaultPlaybackRate).toBe(1.5);
        expect(video.preservesPitch).toBe(true);

        vm.update({ playbackSpeed: 3 });
        expect(video.playbackRate).toBe(3);
        expect(play).toHaveBeenCalledTimes(2);

        vm.update({ playbackState: VideoNotePlaybackState.PREVIEW, playbackSpeed: undefined });
        expect(video.playbackRate).toBe(1);
    });

    it("reports playback progress and the end of playback", () => {
        const vm = new TestVideoNoteViewModel({ ...readySnapshot, playbackState: VideoNotePlaybackState.PLAYING });
        const { container } = render(<VideoNoteBodyView vm={vm} />);
        const video = getVideo(container);
        Object.defineProperty(video, "duration", { value: 8, configurable: true });
        video.currentTime = 2;

        fireEvent.timeUpdate(video);
        fireEvent.ended(video);

        expect(vm.onTimeUpdate).toHaveBeenCalledWith(2, 8);
        expect(vm.onEnded).toHaveBeenCalledTimes(1);
    });

    describe("marks, as in Telegram", () => {
        function box(element: Element): DOMRect {
            return element.getBoundingClientRect();
        }

        it("is a 280px circle with its length in a pill at the bottom left", () => {
            const vm = new TestVideoNoteViewModel(readySnapshot);
            const { container } = render(<VideoNoteBodyView vm={vm} />);
            const circle = box(container.querySelector(`.${styles.circle}`)!);
            const length = box(screen.getByText("0:07"));

            expect(circle.width).toBe(280);
            expect(circle.height).toBe(280);
            expect(length.left - circle.left).toBe(8);
            expect(circle.bottom - length.bottom).toBe(8);
            expect(length.height).toBe(20);
        });

        it("keeps its length at the bottom left while it plays, without a speed of its own", () => {
            const vm = new TestVideoNoteViewModel({
                ...readySnapshot,
                diameter: 360,
                playbackState: VideoNotePlaybackState.PLAYING,
                durationLabel: "0:02",
                playbackSpeed: 1.5,
            });
            const { container } = render(<VideoNoteBodyView vm={vm} />);
            const circle = box(container.querySelector(`.${styles.circle}`)!);
            const length = box(screen.getByText("0:02"));

            expect([length.left - circle.left, circle.bottom - length.bottom]).toEqual([8, 8]);
            expect(screen.queryByRole("button", { name: /^Playback speed/ })).toBeNull();
        });

        it("shows a 30px muted mark at the top while it loops silently, and none while still", () => {
            const vm = new TestVideoNoteViewModel(readySnapshot);
            const { container } = render(<VideoNoteBodyView vm={vm} />);
            const circle = box(container.querySelector(`.${styles.circle}`)!);
            const muted = box(container.querySelector(`.${styles.muted}`)!);

            expect(muted.width).toBe(30);
            expect(muted.top - circle.top).toBe(10);
            expect(muted.left + muted.width / 2).toBe(circle.left + circle.width / 2);

            vm.update({ loopPreview: false });
            expect(container.querySelector(`.${styles.muted}`)).toBeNull();
        });

        it("keeps its marks in proportion where it is small, as in the pinned messages card", () => {
            const vm = new TestVideoNoteViewModel({ ...readySnapshot, diameter: 150 });
            const { container } = render(<VideoNoteBodyView vm={vm} />);
            const circle = box(container.querySelector(`.${styles.circle}`)!);
            const muted = box(container.querySelector(`.${styles.muted}`)!);
            const length = box(screen.getByText("0:07"));

            expect([circle.width, circle.height]).toEqual([150, 150]);
            expect([muted.width, muted.top - circle.top]).toEqual([24, 6]);
            expect(box(container.querySelector(`.${styles.muted} svg`)!).width).toBe(14);
            expect([length.left - circle.left, circle.bottom - length.bottom, length.height]).toEqual([4, 4, 20]);
        });

        it("grows while it plays, with a 3px white ring and no muted mark", () => {
            const vm = new TestVideoNoteViewModel({
                ...readySnapshot,
                diameter: 360,
                playbackState: VideoNotePlaybackState.PLAYING,
                progress: 0.5,
            });
            const { container } = render(<VideoNoteBodyView vm={vm} />);
            const ring = container.querySelector<SVGCircleElement>(`.${styles.progressValue}`)!;

            expect(box(container.querySelector(`.${styles.circle}`)!).width).toBe(360);
            expect(getComputedStyle(ring).strokeWidth).toBe("3px");
            expect(getComputedStyle(ring).stroke).toBe("rgba(255, 255, 255, 0.8)");
            expect(container.querySelector(`.${styles.muted}`)).toBeNull();
        });
    });

    it.each([360, 150])(
        "draws what has played of a %ipx note as one arc clockwise from the top, in screen pixels at any size",
        async (diameter) => {
            const vm = new TestVideoNoteViewModel({
                ...readySnapshot,
                diameter,
                playbackState: VideoNotePlaybackState.PAUSED,
                progress: 0.4,
            });
            const { container } = render(<VideoNoteBodyView vm={vm} />);
            const circle = container.querySelector<HTMLElement>(`.${styles.circle}`)!;
            // On black, where the ring's white shows
            circle.style.background = "black";
            const { left, top, width } = circle.getBoundingClientRect();
            const ring = container.querySelector<SVGCircleElement>(`.${styles.progressValue}`)!;
            const radius = (width / 2) * 0.97;

            /** Whether the ring is drawn at the given angle, clockwise from the top. */
            const drawnAt = async (degrees: number): Promise<boolean> => {
                const angle = (degrees * Math.PI) / 180;
                const red = await screenRed(
                    left + width / 2 + radius * Math.sin(angle),
                    top + width / 2 - radius * Math.cos(angle),
                );
                return red > 128;
            };

            expect(getComputedStyle(ring).strokeWidth).toBe("3px");
            for (const degrees of [20, 90, 130]) expect(await drawnAt(degrees), `${degrees}°`).toBe(true);
            for (const degrees of [160, 200, 270, 340]) expect(await drawnAt(degrees), `${degrees}°`).toBe(false);
        },
    );

    it("shows the upload in its middle, and cancels it", () => {
        const vm = new TestVideoNoteViewModel({
            ...readySnapshot,
            upload: { progress: 0.35, cancelLabel: "Cancel sending" },
        });
        const { container } = render(<VideoNoteBodyView vm={vm} />);
        const cancel = screen.getByRole("button", { name: "Cancel sending" });
        const circle = container.querySelector(`.${styles.circle}`)!.getBoundingClientRect();
        const disc = cancel.getBoundingClientRect();

        expect(disc.width).toBe(48);
        expect(disc.left + 24).toBe(circle.left + circle.width / 2);
        expect(disc.top + 24).toBe(circle.top + circle.height / 2);
        expect(cancel.querySelector("circle")).toHaveAttribute("stroke-dashoffset", "0.65");
        expect(container.querySelector(`.${styles.muted}`)).toBeNull();

        fireEvent.click(cancel);
        expect(vm.onCancelUpload).toHaveBeenCalledTimes(1);
    });

    it("rings the upload's cancel button focused from the keyboard 1px outside it", async () => {
        const vm = new TestVideoNoteViewModel({
            ...readySnapshot,
            upload: { progress: 0.35, cancelLabel: "Cancel sending" },
        });
        render(<VideoNoteBodyView vm={vm} />);
        const cancel = screen.getByRole("button", { name: "Cancel sending" });

        for (let i = 0; i < 5 && document.activeElement !== cancel; i++) await userEvent.tab();

        expect(cancel.matches(":focus-visible")).toBe(true);
        const style = getComputedStyle(cancel);
        expect([style.outlineStyle, style.outlineWidth, style.outlineOffset]).toEqual(["solid", "2px", "1px"]);
    });

    it("says when it scrolls out of the timeline and back", async () => {
        const vm = new TestVideoNoteViewModel(readySnapshot);
        render(
            <div data-testid="timeline" style={{ height: 300, overflowY: "auto" }}>
                <VideoNoteBodyView vm={vm} />
                <div style={{ height: 1000 }} />
            </div>,
        );
        await vi.waitFor(() => expect(vm.onVisibilityChange).toHaveBeenLastCalledWith(true, true));

        screen.getByTestId("timeline").scrollTop = 600;
        await vi.waitFor(() => expect(vm.onVisibilityChange).toHaveBeenLastCalledWith(false, true));

        screen.getByTestId("timeline").scrollTop = 0;
        await vi.waitFor(() => expect(vm.onVisibilityChange).toHaveBeenLastCalledWith(true, true));
    });

    it("says when the pointer or the focus is on it", () => {
        const vm = new TestVideoNoteViewModel(readySnapshot);
        const { container } = render(<VideoNoteBodyView vm={vm} />);
        const root = container.firstElementChild!;
        const toggle = screen.getByRole("button", { name: "Play video message" });

        fireEvent.pointerEnter(root);
        fireEvent.pointerLeave(root);
        fireEvent.focus(toggle);
        fireEvent.blur(toggle);

        expect(vm.onHoverChange.mock.calls).toEqual([[true], [false], [true], [false]]);
    });

    describe("floating", () => {
        const floatingSnapshot: VideoNoteBodyViewSnapshot = {
            ...readySnapshot,
            diameter: 360,
            playbackState: VideoNotePlaybackState.PLAYING,
            toggleLabel: "Pause video message",
            floating: { corner: VideoNoteCorner.TOP_RIGHT, stopLabel: "Stop video message" },
        };

        /** A timeline that scrolls, which contains its layout, as Element's timeline does. */
        function renderInTimeline(vm: TestVideoNoteViewModel): { timeline: HTMLElement; circle: HTMLElement } {
            render(
                <div style={{ width: 400, height: 600, paddingTop: 40 }}>
                    <div data-testid="timeline" style={{ height: 500, overflowY: "auto" }}>
                        <div style={{ containerType: "inline-size" }}>
                            <div style={{ height: 800 }} />
                            <VideoNoteBodyView vm={vm} />
                        </div>
                    </div>
                </div>,
            );
            return {
                timeline: screen.getByTestId("timeline"),
                circle: document.querySelector<HTMLElement>(`.${styles.circle}`)!,
            };
        }

        it("is a 200px circle 16px inside the timeline's corner, kept in place while the timeline scrolls", () => {
            const { timeline, circle } = renderInTimeline(new TestVideoNoteViewModel(floatingSnapshot));
            const bounds = timeline.getBoundingClientRect();

            // On the page rather than in the timeline, whose layout would otherwise hold what is fixed in it
            expect(circle.parentElement).toBe(document.body);
            expect(getComputedStyle(circle).position).toBe("fixed");
            expect(circle.getBoundingClientRect()).toMatchObject({
                width: 200,
                height: 200,
                top: bounds.top + 16,
                right: bounds.right - 16,
            });
            expect(screen.queryByText("0:07")).toBeNull();

            timeline.scrollTop = 100;
            expect(circle.getBoundingClientRect().top).toBe(bounds.top + 16);
        });

        it("goes to the corner it was dragged nearest to, and a click pauses it", async () => {
            const vm = new TestVideoNoteViewModel(floatingSnapshot);
            const { timeline, circle } = renderInTimeline(vm);
            const frame = window.frameElement?.getBoundingClientRect() ?? { left: 0, top: 0 };
            const start = circle.getBoundingClientRect();
            const bounds = timeline.getBoundingClientRect();
            const x = frame.left + start.left + 100;
            const y = frame.top + start.top + 100;

            await commands.mouse("move", x, y);
            await commands.mouse("down");
            await commands.mouse("move", x - (bounds.width - 200), y + 300);
            await commands.mouse("up");
            expect(vm.onFloatingCornerChange).toHaveBeenCalledWith(VideoNoteCorner.BOTTOM_LEFT);
            expect(vm.onToggle).not.toHaveBeenCalled();

            fireEvent.click(screen.getByRole("button", { name: "Pause video message" }));
            expect(vm.onToggle).toHaveBeenCalledTimes(1);
        });

        it("ends a drag only for its own pointer, and takes the next click after a cancelled drag", () => {
            const vm = new TestVideoNoteViewModel(floatingSnapshot);
            const { circle } = renderInTimeline(vm);
            const toggle = screen.getByRole("button", { name: "Pause video message" });
            const start = circle.getBoundingClientRect();
            const pointer = { pointerId: 1, clientX: start.left + 100, clientY: start.top + 100 };
            const dropped = { ...pointer, clientX: pointer.clientX - 100, clientY: pointer.clientY + 300 };

            fireEvent.pointerDown(toggle, pointer);
            fireEvent.pointerMove(toggle, dropped);
            fireEvent.pointerUp(toggle, { ...dropped, pointerId: 2 });
            expect(vm.onFloatingCornerChange).not.toHaveBeenCalled();

            fireEvent.pointerCancel(toggle, dropped);
            expect(vm.onFloatingCornerChange).toHaveBeenCalledWith(VideoNoteCorner.BOTTOM_LEFT);

            // No click follows a cancel, so this one is the user's
            fireEvent.click(toggle);
            expect(vm.onToggle).toHaveBeenCalledTimes(1);
        });

        it("slides to its corner from where it was dropped", () => {
            // The test browser asks for reduced motion; apply the motion rules as a browser that doesn't would
            const motion = document.createElement("style");
            motion.textContent = [...document.styleSheets]
                .flatMap((sheet) => [...sheet.cssRules])
                .filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule)
                .filter((rule) => rule.conditionText === "(prefers-reduced-motion: no-preference)")
                .flatMap((rule) => [...rule.cssRules].map((inner) => inner.cssText))
                .filter((rule) => rule.includes(styles.floating))
                .join("\n");
            document.head.append(motion);
            onTestFinished(() => motion.remove());

            const vm = new TestVideoNoteViewModel(floatingSnapshot);
            vm.onFloatingCornerChange.mockImplementation((corner) =>
                vm.update({ floating: { ...floatingSnapshot.floating!, corner } }),
            );
            const { timeline, circle } = renderInTimeline(vm);
            const toggle = screen.getByRole("button", { name: "Pause video message" });
            const start = circle.getBoundingClientRect();
            const pointer = { pointerId: 1, clientX: start.left + 100, clientY: start.top + 100 };
            const dropped = { ...pointer, clientX: pointer.clientX - 100, clientY: pointer.clientY + 300 };

            fireEvent.pointerDown(toggle, pointer);
            fireEvent.pointerMove(toggle, dropped);
            expect(circle.getBoundingClientRect()).toMatchObject({ left: start.left - 100, top: start.top + 300 });

            fireEvent.pointerUp(toggle, dropped);
            expect(vm.onFloatingCornerChange).toHaveBeenCalledWith(VideoNoteCorner.BOTTOM_LEFT);
            expect(circle.getBoundingClientRect()).toMatchObject({ left: start.left - 100, top: start.top + 300 });

            for (const animation of circle.getAnimations()) animation.finish();
            const bounds = timeline.getBoundingClientRect();
            expect(circle.getBoundingClientRect()).toMatchObject({
                left: bounds.left + 16,
                bottom: bounds.bottom - 16,
            });
        });

        it("keeps its cross and the focus ring around it inside its circle, which clips them", () => {
            const { circle } = renderInTimeline(new TestVideoNoteViewModel(floatingSnapshot));
            const note = circle.getBoundingClientRect();
            const cross = screen.getByRole("button", { name: "Stop video message" }).getBoundingClientRect();
            const fromMiddle = Math.hypot(
                cross.left + cross.width / 2 - (note.left + note.width / 2),
                cross.top + cross.height / 2 - (note.top + note.height / 2),
            );

            expect(cross.width).toBe(28);
            // The app's focus ring is 2px wide and 1px outside (FocusRing.pcss)
            expect(fromMiddle + cross.width / 2 + 3).toBeLessThanOrEqual(note.width / 2);
        });

        it("stops from its cross", () => {
            const vm = new TestVideoNoteViewModel(floatingSnapshot);
            renderInTimeline(vm);

            fireEvent.click(screen.getByRole("button", { name: "Stop video message" }));

            expect(vm.onStop).toHaveBeenCalledTimes(1);
        });
    });

    describe("for Telement's player", () => {
        const playingSnapshot: VideoNoteBodyViewSnapshot = {
            ...readySnapshot,
            diameter: 360,
            loopPreview: false,
            playbackState: VideoNotePlaybackState.PLAYING,
            durationLabel: "0:02",
            toggleLabel: "Pause video message",
        };
        const area = new DOMRect(100, 50, 600, 400);

        it("puts its circle in the message's place while it shows, and floats it in the player's area otherwise", async () => {
            const vm = new TestVideoNoteViewModel(playingSnapshot);
            let anchor: HTMLElement | null = null;
            const onAnchor = vi.fn((element: HTMLElement | null) => (anchor = element));
            const slot = render(<VideoNoteSlotView vm={vm} onAnchor={onAnchor} />);
            expect(anchor).toBeInstanceOf(HTMLElement);
            expect(anchor!.getBoundingClientRect().width).toBe(360);

            const host = { anchor, floatingBounds: () => area };
            const { container, rerender } = render(<VideoNoteBodyView vm={vm} host={host} />);
            const circle = anchor!.querySelector(`.${styles.circle}`)!;
            expect(circle.querySelector("video")).not.toBeNull();
            expect(screen.getByText("0:02")).toBeVisible();
            // The host renders nothing of its own
            expect(container.querySelector(`.${styles.root}`)).not.toBeVisible();

            vm.update({ floating: { corner: VideoNoteCorner.TOP_RIGHT, stopLabel: "Stop video message" } });
            await new Promise(requestAnimationFrame);
            expect(circle.parentElement).toBe(document.body);
            const box = circle.getBoundingClientRect();
            expect([box.left, box.top]).toEqual([area.right - 16 - 200, area.top + 16]);
            expect(screen.queryByText("0:02")).toBeNull();

            // Its message gone, as in another chat, it still floats
            slot.unmount();
            expect(onAnchor).toHaveBeenLastCalledWith(null);
            expect(vm.onVisibilityChange).toHaveBeenLastCalledWith(false, true);
            rerender(<VideoNoteBodyView vm={vm} host={{ anchor: null, floatingBounds: () => area }} />);
            expect(circle.parentElement).toBe(document.body);
        });

        it("moves the playing video to where the player's line is dragged", () => {
            const vm = new TestVideoNoteViewModel(playingSnapshot);
            const { container } = render(<VideoNoteBodyView vm={vm} />);
            const video = getVideo(container);

            vm.update({ seek: { seconds: 1.5, key: 1 } });
            expect(video.currentTime).toBe(1.5);
            video.currentTime = 0.2;
            vm.update({ seek: { seconds: 1.5, key: 2 } });
            expect(video.currentTime).toBe(1.5);
        });
    });
});
