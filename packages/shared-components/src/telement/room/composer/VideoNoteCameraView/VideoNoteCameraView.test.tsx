/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { describe, expect, it } from "vitest";
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "../../../tokens.css";

import { render, screen } from "@test-utils";
import { MockViewModel } from "../../../../core/viewmodel";
import { VideoNoteCameraView, type VideoNoteCameraViewSnapshot } from "./VideoNoteCameraView";
import styles from "./VideoNoteCameraView.module.css";

function renderCamera(changes: Partial<VideoNoteCameraViewSnapshot> = {}): HTMLElement {
    const vm = new MockViewModel<VideoNoteCameraViewSnapshot>({
        cameraProgress: 0,
        cameraLabel: "Camera preview",
        ...changes,
    });
    render(<VideoNoteCameraView vm={vm} />);
    return screen.getByRole("img", { name: "Camera preview" });
}

describe("VideoNoteCameraView", () => {
    it("is Telegram's 264px circle with a 4px accent ring 4.5px outside it", () => {
        const camera = renderCamera({ cameraProgress: 0.25 });
        const circle = camera.querySelector<HTMLElement>(`.${styles.circle}`)!.getBoundingClientRect();
        const ring = camera.querySelector<SVGCircleElement>(`.${styles.ringValue}`)!;

        expect(circle.width).toBe(264);
        expect(camera.getBoundingClientRect().width).toBe(281);
        expect(getComputedStyle(ring).strokeWidth).toBe("4px");
        expect(getComputedStyle(ring).stroke).toBe("rgb(36, 129, 204)");
        expect(ring.getAttribute("stroke-dashoffset")).toBe("0.75");
    });

    it("hides the ring before the recording starts", () => {
        const camera = renderCamera();
        expect(camera.querySelector(`.${styles.ringValue}`)).toHaveAttribute("visibility", "hidden");
    });

    it("shows the camera mirrored", () => {
        const canvas = document.createElement("canvas");
        const stream = canvas.captureStream();
        const camera = renderCamera({ cameraStream: stream });
        const video = camera.querySelector("video")!;

        expect(video.srcObject).toBe(stream);
        expect(video.muted).toBe(true);
        expect(getComputedStyle(video).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
        stream.getTracks().forEach((track) => track.stop());
    });

    it("shows the recording's first frame once stopped", () => {
        const camera = renderCamera({ cameraPoster: "data:image/gif;base64,R0lGODlhAQABAAAAACw=", cameraProgress: 1 });
        expect(camera.querySelector("img")).toHaveAttribute("src", "data:image/gif;base64,R0lGODlhAQABAAAAACw=");
        expect(camera.querySelector("video")).toBeNull();
    });
});
