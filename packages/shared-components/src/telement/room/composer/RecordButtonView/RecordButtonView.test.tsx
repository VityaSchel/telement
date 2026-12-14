/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { describe, expect, it, vi } from "vitest";
import { commands, userEvent } from "vitest/browser";
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "@vector-im/compound-web/dist/style.css";
import "../../../tokens.css";

import { cleanup, fireEvent, render, screen } from "@test-utils";
import { MockViewModel } from "../../../../core/viewmodel";
import {
    RecordButtonView,
    RecordMode,
    RecordPhase,
    type RecordButtonViewActions,
    type RecordButtonViewSnapshot,
} from "./RecordButtonView";
import styles from "./RecordButtonView.module.css";

const snapshot: RecordButtonViewSnapshot = {
    mode: RecordMode.VIDEO,
    phase: RecordPhase.IDLE,
    label: "Video message",
    sendLabel: "Send video message",
    level: 0,
    dragX: 0,
    dragY: 0,
    lockProgress: 0,
};

function renderButton(
    changes: Partial<RecordButtonViewSnapshot> = {},
): MockViewModel<RecordButtonViewSnapshot> & RecordButtonViewActions {
    const vm = new MockViewModel<RecordButtonViewSnapshot>({
        ...snapshot,
        ...changes,
    }) as MockViewModel<RecordButtonViewSnapshot> & RecordButtonViewActions;
    vm.onPressStart = vi.fn();
    vm.onPressMove = vi.fn();
    vm.onPressEnd = vi.fn();
    vm.onPressCancel = vi.fn();
    vm.onKeyboardStart = vi.fn();
    vm.onToggleMode = vi.fn();
    vm.onSend = vi.fn();
    vm.onStop = vi.fn();
    render(
        <div style={{ display: "flex", justifyContent: "flex-end", padding: "220px 80px 80px 80px" }}>
            <RecordButtonView vm={vm} />
        </div>,
    );
    return vm;
}

/** Where a point of the test's frame is on the page, where the real mouse moves. */
function onPage(x: number, y: number): [number, number] {
    const frame = window.frameElement?.getBoundingClientRect() ?? { left: 0, top: 0 };
    return [frame.left + x, frame.top + y];
}

describe("RecordButtonView", () => {
    it("is a button named after what it records", () => {
        renderButton({ mode: RecordMode.VOICE, label: "Voice message" });
        expect(screen.getByRole("button", { name: "Voice message" })).toBeInTheDocument();
        expect(document.querySelector(`.${styles.discArea}`)).toBeNull();
    });

    it("shows the mode hint in an open tooltip", async () => {
        renderButton({ modeHint: "Hold to record video. Click to switch to voice." });
        expect(await screen.findByText("Hold to record video. Click to switch to voice.")).toBeVisible();
    });

    it("shows its label in a tooltip, but not while recording, where the round button covers it", async () => {
        renderButton();
        await userEvent.tab();
        expect(await screen.findByRole("tooltip")).toHaveTextContent("Video message");
        cleanup();

        renderButton({ phase: RecordPhase.HOLDING });
        await userEvent.tab();
        expect(screen.getByRole("button", { name: "Video message" })).toHaveFocus();
        expect(screen.queryByRole("tooltip")).toBeNull();
    });

    it("reports a press, the pointer's moves while it is held anywhere on the page, and its release", async () => {
        const vm = renderButton();
        const box = screen.getByRole("button", { name: "Video message" }).getBoundingClientRect();
        const [x, y] = onPage(box.left + box.width / 2, box.top + box.height / 2);

        await commands.mouse("move", x, y);
        await commands.mouse("down");
        expect(vm.onPressStart).toHaveBeenCalledWith(expect.closeTo(box.left + box.width / 2, 0), expect.anything());
        // Far outside the button, which keeps the pointer it captured
        await commands.mouse("move", x - 150, y - 120);
        expect(vm.onPressMove).toHaveBeenLastCalledWith(
            expect.closeTo(box.left + box.width / 2 - 150, 0),
            expect.closeTo(box.top + box.height / 2 - 120, 0),
        );
        await commands.mouse("up");
        expect(vm.onPressEnd).toHaveBeenCalledTimes(1);
    });

    it("starts a locked recording from Enter or Space, without switching the mode", async () => {
        const vm = renderButton();
        const button = screen.getByRole("button", { name: "Video message" });
        button.focus();

        await userEvent.keyboard("{Enter}");
        await userEvent.keyboard(" ");

        expect(vm.onKeyboardStart).toHaveBeenCalledTimes(2);
        expect(vm.onToggleMode).not.toHaveBeenCalled();
    });

    it("switches the mode from the arrow keys, but not while recording", async () => {
        const vm = renderButton();
        screen.getByRole("button", { name: "Video message" }).focus();

        await userEvent.keyboard("{ArrowLeft}{ArrowRight}{ArrowUp}{ArrowDown}");
        expect(vm.onToggleMode).toHaveBeenCalledTimes(4);
        expect(vm.onKeyboardStart).not.toHaveBeenCalled();
        cleanup();

        const recording = renderButton({ phase: RecordPhase.LOCKED });
        screen.getByRole("button", { name: "Video message" }).focus();
        await userEvent.keyboard("{ArrowLeft}");
        expect(recording.onToggleMode).not.toHaveBeenCalled();
    });

    it("tells screen readers that the mode switched, in a status message there while it doesn't record", () => {
        renderButton();
        expect(screen.getByRole("status")).toBeEmptyDOMElement();
        cleanup();

        // The recording row says what is recorded
        renderButton({ phase: RecordPhase.HOLDING });
        expect(screen.queryByRole("status")).toBeNull();
        cleanup();

        renderButton({
            mode: RecordMode.VOICE,
            label: "Voice message",
            modeAnnouncement: "Press Enter to record voice. Press an arrow key to switch to video.",
        });

        expect(screen.getByRole("button", { name: "Voice message" })).toBeInTheDocument();
        expect(screen.getByRole("status")).toHaveTextContent(
            "Press Enter to record voice. Press an arrow key to switch to video.",
        );
        // Read by screen readers only
        expect(screen.getByRole("status").getBoundingClientRect().width).toBeLessThanOrEqual(1);
    });

    it("switches the mode when assistive technology clicks it", () => {
        const vm = renderButton();
        fireEvent.click(screen.getByRole("button", { name: "Video message" }), { detail: 0 });
        expect(vm.onToggleMode).toHaveBeenCalledTimes(1);
    });

    it("covers the corner with an 80px accent disc and the lock above it while held", () => {
        renderButton({ phase: RecordPhase.HOLDING, dragX: -40 });
        const button = screen.getByRole("button", { name: "Video message" }).getBoundingClientRect();
        const disc = document.querySelector<HTMLElement>(`.${styles.disc}`)!;
        const discBox = disc.getBoundingClientRect();
        const lock = screen.getByTestId("record-lock").getBoundingClientRect();

        expect(discBox.width).toBe(80);
        expect(getComputedStyle(disc).backgroundColor).toBe("rgb(36, 129, 204)");
        // 18px up and left of the button's center, then dragged 40px left
        expect(discBox.left + 40 - (button.left + button.width / 2 - 18 - 40)).toBeCloseTo(0, 0);
        expect(discBox.top - (button.top + button.height / 2 - 18 - 40)).toBeCloseTo(0, 0);
        // The lock's bottom 135px above the disc's center
        expect(lock.bottom).toBeCloseTo(button.top + button.height / 2 - 18 - 135, 0);
        expect(lock.height).toBe(56);
        expect(screen.queryByRole("button", { name: "Send video message" })).toBeNull();
    });

    it("moves the lock up with the pointer, always 6px from the edges of the capsule closing around it", () => {
        const boxes = [0, 0.25, 0.5, 0.75, 1].map((lockProgress) => {
            renderButton({ phase: RecordPhase.HOLDING, dragY: -100 * lockProgress, lockProgress });
            const capsule = screen.getByTestId("record-lock");
            const [lock, arrow] = [...capsule.querySelectorAll("svg")].map((icon) => icon.getBoundingClientRect());
            const box = { capsule: capsule.getBoundingClientRect(), lock, arrow };
            const arrowShown = getComputedStyle(capsule.querySelectorAll("svg")[1]).opacity !== "0";
            cleanup();
            return { ...box, arrowShown };
        });

        for (const [index, { capsule, lock, arrow, arrowShown }] of boxes.entries()) {
            expect(boxes[0].lock.top - lock.top).toBeCloseTo(25 * index, 1);
            expect(lock.top - capsule.top).toBeCloseTo(6, 1);
            expect(lock.left - capsule.left).toBeCloseTo(6, 1);
            expect(capsule.right - lock.right).toBeCloseTo(6, 1);
            expect(capsule.bottom - lock.bottom).toBeGreaterThanOrEqual(5.9);
            if (arrowShown) expect(arrow.bottom).toBeLessThan(capsule.bottom);
        }
        // A circle once the pointer locks the recording
        expect(boxes[4].capsule.height).toBeCloseTo(boxes[4].capsule.width, 1);
    });

    it("sends a locked recording from the round button", () => {
        const vm = renderButton({ phase: RecordPhase.LOCKED });
        expect(screen.queryByTestId("record-lock")).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Send video message" }));

        expect(vm.onSend).toHaveBeenCalledTimes(1);
    });

    it("stops a locked voice recording for review", () => {
        const vm = renderButton({
            mode: RecordMode.VOICE,
            label: "Voice message",
            phase: RecordPhase.LOCKED,
            sendLabel: "Send voice message",
            stopLabel: "Stop recording",
        });

        fireEvent.click(screen.getByRole("button", { name: "Stop recording" }));

        expect(vm.onStop).toHaveBeenCalledTimes(1);
        expect(screen.getByRole("button", { name: "Send voice message" })).toBeInTheDocument();
    });

    it("rings the send disc and the stop button focused from the keyboard 1px outside them", async () => {
        renderButton({
            mode: RecordMode.VOICE,
            label: "Voice message",
            phase: RecordPhase.LOCKED,
            sendLabel: "Send voice message",
            stopLabel: "Stop recording",
        });

        for (const name of ["Send voice message", "Stop recording"]) {
            const button = screen.getByRole("button", { name });
            for (let i = 0; i < 5 && document.activeElement !== button; i++) await userEvent.tab();

            expect(button.matches(":focus-visible")).toBe(true);
            const style = getComputedStyle(button);
            expect([style.outlineStyle, style.outlineWidth, style.outlineOffset]).toEqual(["solid", "2px", "1px"]);
        }
    });

    it("waits to be sent after stopping at the limit", () => {
        renderButton({ phase: RecordPhase.STOPPED });
        expect(screen.getByRole("button", { name: "Send video message" })).toBeInTheDocument();
    });
});
