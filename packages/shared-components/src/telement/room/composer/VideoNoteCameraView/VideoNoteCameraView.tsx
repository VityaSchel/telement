/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type CSSProperties, type JSX, useEffect, useRef } from "react";
import classNames from "classnames";

import { type ViewModel, useViewModel } from "../../../../core/viewmodel";
import styles from "./VideoNoteCameraView.module.css";

export interface VideoNoteCameraViewSnapshot {
    /** The camera while it records, shown mirrored like a mirror; the recording isn't. */
    cameraStream?: MediaStream;
    /** The recording's first frame, shown once the camera has stopped. */
    cameraPoster?: string;
    /** How much of the longest note has been recorded, from 0 to 1, which the ring around the circle fills. */
    cameraProgress: number;
    /** Accessible name of the picture. */
    cameraLabel: string;
}

export type VideoNoteCameraViewModel = ViewModel<VideoNoteCameraViewSnapshot>;

export interface VideoNoteCameraViewProps {
    /** View model providing the state. */
    vm: VideoNoteCameraViewModel;
    /** Class placing the circle over the chat. */
    className?: string;
    /** Where the circle goes, with the class. */
    style?: CSSProperties;
}

/**
 * The camera while a video message records, as Telegram for macOS shows it over the chat: a 264px circle on a soft
 * shadow, with an accent ring around it filling clockwise from the top as the minute a note may last goes by.
 */
export function VideoNoteCameraView({ vm, className, style }: Readonly<VideoNoteCameraViewProps>): JSX.Element {
    const { cameraStream, cameraPoster, cameraProgress, cameraLabel } = useViewModel(vm);
    const videoRef = useRef<HTMLVideoElement>(null);

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = cameraStream ?? null;
        // play() rejects when the stream goes before it starts, which is expected here
        if (cameraStream) video.play()?.catch(() => {});
    }, [cameraStream]);

    const progress = Math.min(Math.max(cameraProgress, 0), 1);

    return (
        <div className={classNames(className, styles.camera)} style={style} role="img" aria-label={cameraLabel}>
            <svg className={styles.ring} viewBox="0 0 281 281" aria-hidden="true">
                <circle
                    className={styles.ringValue}
                    cx="140.5"
                    cy="140.5"
                    r="138.5"
                    pathLength={1}
                    strokeDasharray="1"
                    strokeDashoffset={1 - progress}
                    visibility={progress > 0 ? "visible" : "hidden"}
                />
            </svg>
            <div className={styles.circle}>
                {cameraStream ? (
                    <video ref={videoRef} className={styles.video} muted playsInline autoPlay />
                ) : (
                    cameraPoster && <img className={styles.poster} src={cameraPoster} alt="" />
                )}
            </div>
        </div>
    );
}
