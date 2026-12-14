/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { fireEvent, render, screen } from "test-utils-rtl";
import { MockViewModel, RecordMode, RecordPhase } from "@element-hq/web-shared-components";

import { RecordButton, RecordingRow } from "./ComposerRecorder";
import {
    type ComposerRecorderViewModel,
    type ComposerRecorderViewSnapshot,
} from "../../viewmodels/telement/composer/ComposerRecorderViewModel";

const snapshot: ComposerRecorderViewSnapshot = {
    mode: RecordMode.VIDEO,
    phase: RecordPhase.IDLE,
    recording: false,
    label: "Video message",
    sendLabel: "Send video message",
    level: 0,
    dragX: 0,
    dragY: 0,
    lockProgress: 0,
    cancelProgress: 0,
    recordingTime: "0:05,42",
    recordingHint: "Click outside of circle to cancel",
    slideToCancel: false,
    recordingRunning: true,
    recordingAnnouncement: "Recording a video message, 0:00",
    cameraProgress: 0.1,
    cameraLabel: "Camera preview",
};

function mockVm(changes: Partial<ComposerRecorderViewSnapshot> = {}): ComposerRecorderViewModel {
    const vm = new MockViewModel<ComposerRecorderViewSnapshot>({ ...snapshot, ...changes });
    return Object.assign(vm, {
        onPressStart: vi.fn(),
        onPressMove: vi.fn(),
        onPressEnd: vi.fn(),
        onPressCancel: vi.fn(),
        onKeyboardStart: vi.fn(),
        onToggleMode: vi.fn(),
        onSend: vi.fn(),
        onStop: vi.fn(),
        onKeyDown: vi.fn().mockReturnValue(true),
        onClickOutside: vi.fn().mockReturnValue(true),
    }) as unknown as ComposerRecorderViewModel;
}

/** A room's timeline above its composer, which the camera centres on. */
function renderInRoom(vm: ComposerRecorderViewModel): void {
    render(
        <main className="mx_RoomView_body">
            <div className="mx_RoomView_timeline" />
            <div className="mx_MessageComposer">
                <div className="mx_MessageComposer_row">
                    <button>Elsewhere</button>
                    <RecordButton vm={vm} />
                    <RecordingRow vm={vm} />
                </div>
            </div>
        </main>,
    );
}

describe("ComposerRecorder", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("shows only the record button while nothing records", () => {
        renderInRoom(mockVm());

        expect(screen.getByRole("button", { name: "Video message" })).toBeInTheDocument();
        expect(document.querySelector(".mx_VideoNoteCamera")).toBeNull();
    });

    it("centres the camera over the chat while a video message records", () => {
        const rect = HTMLElement.prototype.getBoundingClientRect;
        vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
            return this.classList.contains("mx_RoomView_timeline") ? new DOMRect(300, 60, 600, 500) : rect.call(this);
        });
        // The app's element, beside which dialogs are, over it
        const app = document.createElement("div");
        app.id = "matrixchat";
        document.body.append(app);
        onTestFinished(() => app.remove());
        renderInRoom(mockVm({ phase: RecordPhase.HOLDING, recording: true }));
        const camera = screen.getByRole("img", { name: "Camera preview" });

        expect(camera).toHaveClass("mx_VideoNoteCamera");
        expect(camera.parentElement).toBe(app);
        expect(camera.style.left).toBe("600px");
        expect(camera.style.top).toBe("310px");
    });

    it("shows no camera for a voice message", () => {
        renderInRoom(mockVm({ mode: RecordMode.VOICE, phase: RecordPhase.HOLDING, recording: true }));
        expect(document.querySelector(".mx_VideoNoteCamera")).toBeNull();
        expect(document.querySelector(".mx_RecordButton_camera")).toBeNull();
    });

    it("hands Escape and Enter to the recording, wherever the focus is", () => {
        const vm = mockVm({ phase: RecordPhase.LOCKED, recording: true });
        renderInRoom(vm);

        const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
        fireEvent.keyDown(elsewhere, { key: "Escape" });
        fireEvent.keyDown(elsewhere, { key: "Enter" });

        expect(vm.onKeyDown).toHaveBeenCalledWith("Escape");
        expect(vm.onKeyDown).toHaveBeenCalledWith("Enter");
    });

    it("asks before a click elsewhere throws a locked recording away, and keeps the click from the page", () => {
        const vm = mockVm({ phase: RecordPhase.LOCKED, recording: true });
        renderInRoom(vm);
        const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
        const onClick = vi.fn();
        elsewhere.addEventListener("click", onClick);

        fireEvent.click(elsewhere);

        expect(vm.onClickOutside).toHaveBeenCalledTimes(1);
        expect(onClick).not.toHaveBeenCalled();
    });

    it("lets the round button take its own click", () => {
        const vm = mockVm({ phase: RecordPhase.LOCKED, recording: true });
        renderInRoom(vm);

        fireEvent.click(screen.getByRole("button", { name: "Send video message" }));

        expect(vm.onSend).toHaveBeenCalledTimes(1);
        expect(vm.onClickOutside).not.toHaveBeenCalled();
    });

    it("listens to nothing while nothing records", () => {
        const vm = mockVm();
        renderInRoom(vm);

        fireEvent.keyDown(document.body, { key: "Escape" });
        fireEvent.click(screen.getByRole("button", { name: "Elsewhere" }));

        expect(vm.onKeyDown).not.toHaveBeenCalled();
        expect(vm.onClickOutside).not.toHaveBeenCalled();
    });

    it("shows the recording row", () => {
        renderInRoom(mockVm({ phase: RecordPhase.HOLDING, recording: true }));
        expect(screen.getByText("0:05,42")).toBeInTheDocument();
        expect(screen.getByRole("status")).toHaveTextContent("Recording a video message, 0:00");
    });
});
