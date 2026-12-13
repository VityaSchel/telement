/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, {
    type JSX,
    type PointerEvent,
    type SyntheticEvent,
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from "react";
import { createPortal } from "react-dom";
import classNames from "classnames";
import {
    CloseIcon,
    FileErrorIcon,
    PlaySolidIcon,
    VisibilityOnIcon,
    VolumeOffSolidIcon,
} from "@vector-im/compound-design-tokens/assets/web/icons";
import { InlineSpinner } from "@vector-im/compound-web";

import { type ViewModel, useViewModel } from "../../../../core/viewmodel";
import styles from "./VideoNoteBodyView.module.css";

/**
 * Render states of a video note body.
 */
export const VideoNoteBodyViewState = {
    ERROR: "ERROR",
    HIDDEN: "HIDDEN",
    LOADING: "LOADING",
    READY: "READY",
} as const;

export type VideoNoteBodyViewState = (typeof VideoNoteBodyViewState)[keyof typeof VideoNoteBodyViewState];

/**
 * Playback modes of a ready video note.
 *
 * In `PREVIEW` the note is idle, or loops silently while it is on screen when video messages may autoplay.
 * `PLAYING` and `PAUSED` are playback with sound that the user started.
 */
export const VideoNotePlaybackState = {
    PREVIEW: "PREVIEW",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
} as const;

export type VideoNotePlaybackState = (typeof VideoNotePlaybackState)[keyof typeof VideoNotePlaybackState];

/**
 * The corner of the chat where a playing note floats while it is scrolled away.
 */
export const VideoNoteCorner = {
    TOP_LEFT: "top-left",
    TOP_RIGHT: "top-right",
    BOTTOM_LEFT: "bottom-left",
    BOTTOM_RIGHT: "bottom-right",
} as const;

export type VideoNoteCorner = (typeof VideoNoteCorner)[keyof typeof VideoNoteCorner];

export interface VideoNoteBodyViewSnapshot {
    /**
     * The current render state.
     */
    state: VideoNoteBodyViewState;
    /**
     * Diameter of the circle in pixels.
     */
    diameter: number;
    /**
     * Video source URL.
     */
    src?: string;
    /**
     * Poster image URL shown until the video plays.
     */
    poster?: string;
    /**
     * Whether the note loops silently while in the preview state.
     */
    loopPreview?: boolean;
    /**
     * Current playback mode.
     */
    playbackState?: VideoNotePlaybackState;
    /**
     * Playback progress from 0 to 1, drawn as a ring while playing or paused.
     */
    progress?: number;
    /**
     * The note's length, or how far it has played, shown at its bottom left: "0:12".
     */
    durationLabel?: string;
    /**
     * While it plays with sound or is paused: the speed it plays at, as a multiple of its own, which the player's speed
     * menu sets. It loops silently at its own speed.
     */
    playbackSpeed?: number;
    /**
     * Accessible label of the button that plays or pauses the note.
     */
    toggleLabel?: string;
    /**
     * Label of the button that reveals hidden media.
     */
    hiddenButtonLabel?: string;
    /**
     * Label shown when the media cannot be loaded.
     */
    errorLabel?: string;
    /**
     * While the note this device sends uploads: how much has, and the label of the button that cancels it.
     */
    upload?: { progress: number; cancelLabel: string };
    /**
     * While the playing note is scrolled away: the corner of the chat it floats in, and the label of its stop button.
     */
    floating?: { corner: VideoNoteCorner; stopLabel: string };
    /**
     * Where to move the playing note to, as the player's line is dragged: a new key for each move.
     */
    seek?: { seconds: number; key: number };
}

export interface VideoNoteBodyViewActions {
    /**
     * Invoked when the user chooses to reveal hidden media.
     */
    onPreviewClick?: () => void;
    /**
     * Invoked when the user clicks the note to play or pause it.
     */
    onToggle?: () => void;
    /**
     * Invoked as playback progresses.
     */
    onTimeUpdate?: (currentTimeSeconds: number, durationSeconds: number) => void;
    /**
     * Invoked when playback with sound reaches the end.
     */
    onEnded?: () => void;
    /**
     * Invoked when the user cancels the upload of a note this device sends.
     */
    onCancelUpload?: () => void;
    /**
     * Invoked when the note scrolls into or out of the part of the timeline that shows, or the window is hidden or
     * shown again.
     */
    onVisibilityChange?: (inTimeline: boolean, windowVisible: boolean) => void;
    /**
     * Invoked when the pointer or the focus comes onto the note or leaves it.
     */
    onHoverChange?: (hovered: boolean) => void;
    /**
     * Invoked when the floating note is dragged to another corner.
     */
    onFloatingCornerChange?: (corner: VideoNoteCorner) => void;
    /**
     * Invoked when the user stops the floating note.
     */
    onStop?: () => void;
}

export type VideoNoteBodyViewModel = ViewModel<VideoNoteBodyViewSnapshot, VideoNoteBodyViewActions>;

/**
 * Where Telement's player renders a playing note from, outside the timeline, so that it plays on in other chats.
 */
export interface VideoNoteHost {
    /** The message's place in the timeline (see {@link VideoNoteSlotView}), where the circle goes while it shows. */
    anchor: HTMLElement | null;
    /** The area the circle floats in a corner of otherwise, such as the timeline of the chat open now. */
    floatingBounds: () => DOMRect | null;
}

interface VideoNoteBodyViewProps {
    /**
     * View model providing render state and actions.
     */
    vm: VideoNoteBodyViewModel;
    /**
     * Optional host CSS class.
     */
    className?: string;
    /**
     * Telement: renders the note for the player, from outside the timeline. Its circle goes to the message's place
     * while it shows, and floats in a corner of the container otherwise.
     */
    host?: VideoNoteHost;
}

/** Telegram's floating note: 200px, 16px from the chat's edges. */
const FLOATING_SIZE = 200;
const FLOATING_MARGIN = 16;
/** How far the pointer moves on the floating note before it drags it rather than clicks it. */
const DRAG_SLOP_PX = 4;

/**
 * Plays the media element according to the playback state, which the `<video>` attributes alone can't express:
 * starting playback with sound restarts a note that was looping silently, at the chosen speed with its pitch kept.
 */
function useVideoPlayback(
    state: VideoNoteBodyViewState,
    playbackState: VideoNotePlaybackState,
    loopPreview: boolean,
    playbackSpeed: number,
    seek: VideoNoteBodyViewSnapshot["seek"],
): React.RefObject<HTMLVideoElement | null> {
    const videoRef = useRef<HTMLVideoElement>(null);
    const previousPlaybackState = useRef<VideoNotePlaybackState>(playbackState);

    useEffect(() => {
        const video = videoRef.current;
        if (state !== VideoNoteBodyViewState.READY || !video) return;

        const previous = previousPlaybackState.current;
        previousPlaybackState.current = playbackState;
        const inPreview = playbackState === VideoNotePlaybackState.PREVIEW;
        video.muted = inPreview;
        video.loop = inPreview;

        if (playbackState === VideoNotePlaybackState.PLAYING) {
            if (previous === VideoNotePlaybackState.PREVIEW) video.currentTime = 0;
            playIgnoringInterruptions(video);
        } else if (inPreview && loopPreview) {
            playIgnoringInterruptions(video);
        } else {
            video.pause();
            if (inPreview && previous !== VideoNotePlaybackState.PREVIEW) video.currentTime = 0;
        }
    }, [state, playbackState, loopPreview]);

    useEffect(() => {
        const video = videoRef.current;
        if (state !== VideoNoteBodyViewState.READY || !video || !seek) return;
        video.currentTime = seek.seconds;
    }, [state, seek]);

    useEffect(() => {
        const video = videoRef.current;
        if (state !== VideoNoteBodyViewState.READY || !video) return;
        const rate = playbackState === VideoNotePlaybackState.PREVIEW ? 1 : playbackSpeed;
        video.preservesPitch = true;
        video.defaultPlaybackRate = rate;
        video.playbackRate = rate;
    }, [state, playbackState, playbackSpeed]);

    return videoRef;
}

function playIgnoringInterruptions(video: HTMLVideoElement): void {
    // play() rejects when a later pause() interrupts it, which is expected here.
    video.play()?.catch(() => {});
}

/**
 * Tells the view model whether the note is on screen: in the part of its scrolling timeline that shows, in a window
 * that isn't hidden.
 */
function useVisibility(element: React.RefObject<HTMLElement | null>, vm: VideoNoteBodyViewModel, enabled = true): void {
    useEffect(() => {
        const target = element.current;
        if (!enabled || !target || typeof IntersectionObserver === "undefined") return;
        let intersecting = false;
        const report = (): void => vm.onVisibilityChange?.(intersecting, document.visibilityState !== "hidden");
        const observer = new IntersectionObserver(([entry]) => {
            intersecting = entry.isIntersecting;
            report();
        });
        observer.observe(target);
        document.addEventListener("visibilitychange", report);
        return () => {
            observer.disconnect();
            document.removeEventListener("visibilitychange", report);
        };
    }, [element, vm, enabled]);
}

/** The scrolling timeline the note is in, whose corners the floating note goes to. */
function scrollingAncestor(element: HTMLElement): HTMLElement | null {
    for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
        if (/auto|scroll/.test(getComputedStyle(ancestor).overflowY)) return ancestor;
    }
    return null;
}

/**
 * Where the floating note goes on the page: a corner of the timeline it floats in. It follows that timeline every frame
 * while it floats, as the chat it floats in can change under it, as when another chat opens and lays out after it.
 */
function useFloatingPlacement(
    area: () => DOMRect | null,
    corner: VideoNoteCorner | undefined,
): { left: number; top: number } | undefined {
    const [placement, setPlacement] = useState<{ left: number; top: number }>();

    useLayoutEffect(() => {
        if (!corner) {
            setPlacement(undefined);
            return;
        }
        let frame = 0;
        const place = (): void => {
            const bounds = area();
            if (bounds) {
                const left = corner.endsWith("left")
                    ? bounds.left + FLOATING_MARGIN
                    : bounds.right - FLOATING_MARGIN - FLOATING_SIZE;
                const top = corner.startsWith("top")
                    ? bounds.top + FLOATING_MARGIN
                    : bounds.bottom - FLOATING_MARGIN - FLOATING_SIZE;
                setPlacement((current) => (current?.left === left && current.top === top ? current : { left, top }));
            }
            frame = requestAnimationFrame(place);
        };
        place();
        return () => cancelAnimationFrame(frame);
    }, [area, corner]);

    return placement;
}

/** The corner nearest to where the floating note was dropped. */
function nearestCorner(circle: DOMRect, timeline: DOMRect): VideoNoteCorner {
    const top = circle.top + circle.height / 2 < timeline.top + timeline.height / 2;
    const left = circle.left + circle.width / 2 < timeline.left + timeline.width / 2;
    if (top) return left ? VideoNoteCorner.TOP_LEFT : VideoNoteCorner.TOP_RIGHT;
    return left ? VideoNoteCorner.BOTTOM_LEFT : VideoNoteCorner.BOTTOM_RIGHT;
}

interface Drag {
    pointerId: number;
    /** Where the pointer went down. */
    x: number;
    y: number;
    /** Where the circle was then. */
    start: DOMRect;
    /** How far the pointer has moved since. */
    dx: number;
    dy: number;
    moved: boolean;
}

/**
 * Renders a round video message ("video note"), as Telegram does: a circle that loops silently while it is on
 * screen and plays with sound when clicked, growing while it plays, with a progress ring, its length at its bottom
 * left, and the speed it plays at beside it, and a muted mark at its top. Scrolled away while it plays, it floats in a
 * corner of the chat. While it uploads, a ring with a cancel button sits in its middle.
 */
export function VideoNoteBodyView({ vm, className, host }: Readonly<VideoNoteBodyViewProps>): JSX.Element {
    const {
        state,
        diameter,
        src,
        poster,
        loopPreview = false,
        playbackState = VideoNotePlaybackState.PREVIEW,
        progress = 0,
        durationLabel,
        playbackSpeed,
        toggleLabel,
        hiddenButtonLabel,
        errorLabel,
        upload,
        floating,
        seek,
    } = useViewModel(vm);
    const videoRef = useVideoPlayback(state, playbackState, loopPreview, playbackSpeed ?? 1, seek);
    const rootRef = useRef<HTMLDivElement>(null);
    // The circle is an element of its own, which moves from the timeline to the page while the note floats, as
    // anything fixed in the timeline would scroll with it: the timeline contains its layout. Moving the element keeps
    // its video playing, where rendering it elsewhere would start a new one.
    const circleRef = useRef<HTMLDivElement>(null);
    circleRef.current ??= document.createElement("div");
    const drag = useRef<Drag | null>(null);
    const justDragged = useRef(false);
    const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null);
    // For the player, the message's place reports whether it shows (VideoNoteSlotView)
    useVisibility(rootRef, vm, !host);
    const hostBounds = host?.floatingBounds;
    const floatingBounds = useCallback((): DOMRect | null => {
        if (hostBounds) return hostBounds();
        const timeline = rootRef.current && scrollingAncestor(rootRef.current);
        return timeline?.getBoundingClientRect() ?? null;
    }, [hostBounds]);
    const placement = useFloatingPlacement(floatingBounds, floating?.corner);
    const floatingStyle = floating && placement;
    const ready = state === VideoNoteBodyViewState.READY;

    useLayoutEffect(() => {
        const circle = circleRef.current!;
        circle.className = classNames(styles.circle, floatingStyle && styles.floating, dragOffset && styles.dragging);
        circle.style.left = floatingStyle ? `${floatingStyle.left}px` : "";
        circle.style.top = floatingStyle ? `${floatingStyle.top}px` : "";
        circle.style.transform = floatingStyle && dragOffset ? `translate(${dragOffset.x}px, ${dragOffset.y}px)` : "";
        const inPlace = host ? host.anchor : rootRef.current;
        const parent = !ready ? null : floatingStyle ? document.body : inPlace;
        if (!parent) circle.remove();
        else if (circle.parentElement !== parent) parent.prepend(circle);
    });
    useEffect(() => {
        const circle = circleRef.current!;
        return () => circle.remove();
    }, []);

    if (state === VideoNoteBodyViewState.ERROR) {
        return (
            <span className={classNames(className, styles.error)}>
                <FileErrorIcon width="16" height="16" />
                {errorLabel}
            </span>
        );
    }

    const rootStyle = { width: diameter };

    if (state === VideoNoteBodyViewState.HIDDEN) {
        return (
            <div ref={rootRef} className={classNames(className, styles.root)} style={rootStyle}>
                <div className={styles.circle}>
                    <button type="button" className={styles.hiddenButton} onClick={vm.onPreviewClick}>
                        <VisibilityOnIcon width="24" height="24" />
                        <span>{hiddenButtonLabel}</span>
                    </button>
                </div>
            </div>
        );
    }

    if (state === VideoNoteBodyViewState.LOADING) {
        return (
            <div ref={rootRef} className={classNames(className, styles.root)} style={rootStyle}>
                <div className={classNames(styles.circle, styles.loading)}>
                    <InlineSpinner aria-label="Loading..." role="progressbar" />
                </div>
            </div>
        );
    }

    const inPreview = playbackState === VideoNotePlaybackState.PREVIEW;
    const onTimeUpdate = (event: SyntheticEvent<HTMLVideoElement>): void => {
        vm.onTimeUpdate?.(event.currentTarget.currentTime, event.currentTarget.duration);
    };

    // A floating note is dragged by the pointer and snaps to the nearest corner; a press that doesn't move clicks it
    const onPointerDown = (event: PointerEvent<HTMLButtonElement>): void => {
        if (!floating || event.button !== 0 || !circleRef.current) return;
        drag.current = {
            pointerId: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            start: circleRef.current.getBoundingClientRect(),
            dx: 0,
            dy: 0,
            moved: false,
        };
        try {
            event.currentTarget.setPointerCapture(event.pointerId);
        } catch {}
    };
    const onPointerMove = (event: PointerEvent<HTMLButtonElement>): void => {
        const current = drag.current;
        if (!current || current.pointerId !== event.pointerId) return;
        current.dx = event.clientX - current.x;
        current.dy = event.clientY - current.y;
        if (!current.moved && Math.hypot(current.dx, current.dy) <= DRAG_SLOP_PX) return;
        current.moved = true;
        setDragOffset({ x: current.dx, y: current.dy });
    };
    const onPointerUp = (): void => {
        const current = drag.current;
        drag.current = null;
        if (!current?.moved) return;
        justDragged.current = true;
        const area = floatingBounds();
        if (area) {
            const { start, dx, dy } = current;
            const dropped = new DOMRect(start.x + dx, start.y + dy, start.width, start.height);
            vm.onFloatingCornerChange?.(nearestCorner(dropped, area));
        }
        setDragOffset(null);
    };
    const onToggleClick = (): void => {
        // The click that ends a drag isn't a click on the note
        if (justDragged.current) {
            justDragged.current = false;
            return;
        }
        vm.onToggle?.();
    };

    return (
        <div
            ref={rootRef}
            className={classNames(className, styles.root)}
            style={rootStyle}
            // The player's note shows only in its circle, which goes to the message's place or floats
            hidden={!!host}
            onPointerEnter={() => vm.onHoverChange?.(true)}
            onPointerLeave={() => vm.onHoverChange?.(false)}
            onFocus={() => vm.onHoverChange?.(true)}
            onBlur={() => vm.onHoverChange?.(false)}
        >
            {createPortal(
                <>
                    <video
                        ref={videoRef}
                        className={styles.video}
                        src={src}
                        poster={poster}
                        preload={loopPreview ? "auto" : "metadata"}
                        muted={inPreview}
                        loop={inPreview}
                        playsInline
                        crossOrigin="anonymous"
                        onTimeUpdate={onTimeUpdate}
                        onLoadedMetadata={onTimeUpdate}
                        onEnded={vm.onEnded}
                    />
                    {!inPreview && (
                        <svg className={styles.progress} viewBox="0 0 100 100" aria-hidden="true">
                            <circle
                                className={styles.progressValue}
                                cx="50"
                                cy="50"
                                r="48.5"
                                pathLength={1}
                                strokeDasharray="1"
                                strokeDashoffset={1 - Math.min(Math.max(progress, 0), 1)}
                                vectorEffect="non-scaling-stroke"
                            />
                        </svg>
                    )}
                    {playbackState === VideoNotePlaybackState.PAUSED && (
                        <PlaySolidIcon className={styles.pausedIcon} width="48" height="48" aria-hidden="true" />
                    )}
                    <button
                        type="button"
                        className={styles.toggle}
                        aria-label={toggleLabel}
                        aria-pressed={playbackState === VideoNotePlaybackState.PLAYING}
                        onClick={onToggleClick}
                        onPointerDown={onPointerDown}
                        onPointerMove={onPointerMove}
                        onPointerUp={onPointerUp}
                        onPointerCancel={onPointerUp}
                    />
                    {inPreview && loopPreview && !upload && (
                        <span className={styles.muted} aria-hidden="true">
                            <VolumeOffSolidIcon width="16" height="16" />
                        </span>
                    )}
                    {upload && (
                        <button
                            type="button"
                            className={styles.upload}
                            aria-label={upload.cancelLabel}
                            onClick={vm.onCancelUpload}
                        >
                            <svg className={styles.uploadRing} viewBox="0 0 48 48" aria-hidden="true">
                                <circle
                                    cx="24"
                                    cy="24"
                                    r="20"
                                    pathLength={1}
                                    strokeDasharray="1"
                                    strokeDashoffset={1 - Math.min(Math.max(upload.progress, 0), 1)}
                                />
                            </svg>
                            <CloseIcon width="20" height="20" aria-hidden="true" />
                        </button>
                    )}
                    {floatingStyle && floating && (
                        <button
                            type="button"
                            className={styles.stop}
                            aria-label={floating.stopLabel}
                            onClick={vm.onStop}
                        >
                            <CloseIcon width="16" height="16" aria-hidden="true" />
                        </button>
                    )}
                </>,
                circleRef.current,
            )}
            {/* For the player, the message's place shows the length (VideoNoteSlotView) */}
            {durationLabel && !floatingStyle && !host && (
                <div className={styles.badges}>
                    <span className={styles.duration}>{durationLabel}</span>
                </div>
            )}
        </div>
    );
}
