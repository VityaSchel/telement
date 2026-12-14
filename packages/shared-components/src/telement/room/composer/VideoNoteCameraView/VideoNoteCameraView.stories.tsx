/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ReactNode, useEffect, useMemo, useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { VideoNoteCameraView, type VideoNoteCameraViewSnapshot } from "./VideoNoteCameraView";
import { useMockedViewModel } from "../../../../core/viewmodel/useMockedViewModel";
import { withViewDocs } from "../../../../../.storybook/withViewDocs";

/** Draws a still scene: a sky, a sun and a hill, with text that shows the picture is mirrored. */
function drawScene(canvas: HTMLCanvasElement): void {
    const context = canvas.getContext("2d")!;
    const sky = context.createLinearGradient(0, 0, 0, 512);
    sky.addColorStop(0, "#4aa3e8");
    sky.addColorStop(1, "#a6d8f5");
    context.fillStyle = sky;
    context.fillRect(0, 0, 512, 512);
    context.fillStyle = "#fff3b0";
    context.beginPath();
    context.arc(256, 200, 80, 0, 2 * Math.PI);
    context.fill();
    context.fillStyle = "#4caf50";
    context.fillRect(0, 330, 512, 182);
    context.fillStyle = "#1b5e20";
    context.font = "bold 48px sans-serif";
    context.fillText("Hi!", 60, 440);
}

/** A camera stream showing the scene, redrawn every frame so the video always has one. */
function useSceneStream(live?: boolean): MediaStream | undefined {
    const [stream, setStream] = useState<MediaStream>();
    useEffect(() => {
        if (!live) return;
        const canvas = document.createElement("canvas");
        canvas.width = 512;
        canvas.height = 512;
        let frame = 0;
        const draw = (): void => {
            drawScene(canvas);
            frame = requestAnimationFrame(draw);
        };
        draw();
        const captured = canvas.captureStream(30);
        setStream(captured);
        return () => {
            cancelAnimationFrame(frame);
            captured.getTracks().forEach((track) => track.stop());
        };
    }, [live]);
    return live ? stream : undefined;
}

function scenePoster(): string {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    drawScene(canvas);
    return canvas.toDataURL("image/png");
}

type StoryProps = VideoNoteCameraViewSnapshot & { live?: boolean; poster?: boolean };

const VideoNoteCameraViewWrapperImpl = ({ live, poster, ...snapshot }: StoryProps): ReactNode => {
    const stream = useSceneStream(live);
    const posterUrl = useMemo(() => (poster ? scenePoster() : undefined), [poster]);
    const vm = useMockedViewModel({ ...snapshot, cameraStream: stream, cameraPoster: posterUrl }, {});
    return (
        <div style={{ padding: 40 }}>
            <VideoNoteCameraView vm={vm} />
        </div>
    );
};

const VideoNoteCameraViewWrapper = withViewDocs(VideoNoteCameraViewWrapperImpl, VideoNoteCameraView);

const meta = {
    title: "Telement/Composer/VideoNoteCameraView",
    component: VideoNoteCameraViewWrapper,
    tags: ["autodocs"],
    args: {
        cameraProgress: 0,
        cameraLabel: "Camera preview",
    },
} satisfies Meta<typeof VideoNoteCameraViewWrapper>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Before the camera's first frame. */
export const Starting: Story = {};

/** 5 seconds in, mirrored. */
export const Recording: Story = {
    args: { live: true, cameraProgress: 5 / 60 },
};

/** Stopped at the limit, showing the recording's first frame. */
export const Stopped: Story = {
    args: { poster: true, cameraProgress: 1 },
};
