/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type CSSProperties, type JSX, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import classNames from "classnames";
import {
    RecordButtonView,
    RecordingRowView,
    RecordMode,
    RecordPhase,
    VideoNoteCameraView,
    useViewModel,
} from "@element-hq/web-shared-components";

import { type ComposerRecorderViewModel } from "../../viewmodels/telement/composer/ComposerRecorderViewModel";

interface ComposerRecorderProps {
    /** The view model recording from this composer. */
    vm: ComposerRecorderViewModel;
}

/** Where the camera circle goes: the middle of the chat's timeline above the composer. */
function useCameraPosition(anchor: React.RefObject<HTMLElement | null>, shown: boolean): CSSProperties | null {
    const [position, setPosition] = useState<CSSProperties | null>(null);

    useLayoutEffect(() => {
        if (!shown || !anchor.current) {
            setPosition(null);
            return;
        }
        const timeline = anchor.current
            .closest(".mx_RoomView_body, .mx_ThreadView")
            ?.querySelector<HTMLElement>(".mx_RoomView_timeline, .mx_ThreadView_timelinePanelWrapper");
        if (!timeline) return;
        const place = (): void => {
            const rect = timeline.getBoundingClientRect();
            setPosition({ left: rect.left + rect.width / 2, top: rect.top + rect.height / 2 });
        };
        place();
        const observer = new ResizeObserver(place);
        observer.observe(timeline);
        window.addEventListener("resize", place);
        return () => {
            observer.disconnect();
            window.removeEventListener("resize", place);
        };
    }, [anchor, shown]);

    return position;
}

/**
 * The composer's record button with what shows while it records: the round button and lock over the composer's
 * corner and, for a video message, the camera over the chat, which is dimmed. While a recording is locked, Escape and Enter anywhere
 * cancel and send it, and a click anywhere else asks whether to discard it.
 */
export function RecordButton({ vm }: Readonly<ComposerRecorderProps>): JSX.Element {
    const { phase, mode } = useViewModel(vm);
    const root = useRef<HTMLSpanElement>(null);
    const recording = phase !== RecordPhase.IDLE;
    const showsCamera = recording && mode === RecordMode.VIDEO;
    const cameraPosition = useCameraPosition(root, showsCamera);

    useEffect(() => {
        if (!recording) return;
        const onKeyDown = (event: KeyboardEvent): void => {
            if (vm.onKeyDown(event.key)) {
                event.preventDefault();
                event.stopPropagation();
            }
        };
        const onClick = (event: MouseEvent): void => {
            if (event.target instanceof Node && root.current?.contains(event.target)) return;
            // Dialogs opened from here, such as the one asking to discard the recording, take their own clicks
            if (event.target instanceof Element && event.target.closest(".mx_Dialog_wrapper")) return;
            if (vm.onClickOutside()) {
                event.preventDefault();
                event.stopPropagation();
            }
        };
        window.addEventListener("keydown", onKeyDown, true);
        window.addEventListener("click", onClick, true);
        return () => {
            window.removeEventListener("keydown", onKeyDown, true);
            window.removeEventListener("click", onClick, true);
        };
    }, [recording, vm]);

    return (
        <span ref={root} className={classNames("mx_RecordButton", showsCamera && "mx_RecordButton_camera")}>
            <RecordButtonView vm={vm} className="mx_MessageComposer_button" />
            {cameraPosition &&
                createPortal(
                    <VideoNoteCameraView vm={vm} className="mx_VideoNoteCamera" style={cameraPosition} />,
                    // In the app's own layer, which dialogs, such as the one asking to discard the note, cover
                    document.getElementById("matrixchat") ?? document.body,
                )}
        </span>
    );
}

/**
 * The row that takes the composer's place while recording: the dot, the length and how to cancel.
 */
export function RecordingRow({ vm }: Readonly<ComposerRecorderProps>): JSX.Element {
    return <RecordingRowView vm={vm} className="mx_RecordingRow" />;
}
