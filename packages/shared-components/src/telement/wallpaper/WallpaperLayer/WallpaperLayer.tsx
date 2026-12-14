/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type CSSProperties, type HTMLAttributes, type JSX, type RefObject, useEffect, useRef } from "react";
import classNames from "classnames";

import type { ChatWallpaperColors, ChatWallpaperLook, ChatWallpaperPreset } from "../presets";
import {
    easeGradientStep,
    getAverageColor,
    GRADIENT_SIZE,
    GRADIENT_STEP_DURATION_MS,
    paintGradient,
} from "../gradient";
import styles from "./WallpaperLayer.module.css";

/** Props for {@link WallpaperLayer}. */
export interface WallpaperLayerProps extends HTMLAttributes<HTMLDivElement> {
    /** The wallpaper to draw. */
    preset: ChatWallpaperPreset;
    /** The step the gradient is at. When it changes, the gradient moves to it over half a second. */
    step: number;
    /** The URL of the pattern's SVG. */
    patternUrl: string;
    /** How tall a tile of the pattern is, in pixels. */
    patternSize: number;
}

function paint(canvas: HTMLCanvasElement | null, colors: ChatWallpaperColors, phase: number): void {
    const context = canvas?.getContext("2d");
    if (!context) return;
    const image = context.createImageData(GRADIENT_SIZE, GRADIENT_SIZE);
    paintGradient(image, colors, phase);
    context.putImageData(image, 0, 0);
}

/** Paints the gradient, animating it to each new step from wherever it is; nothing runs between steps. */
function useGradient(
    canvas: RefObject<HTMLCanvasElement | null>,
    colors: ChatWallpaperColors | undefined,
    step: number,
): void {
    const phase = useRef(step);

    useEffect(() => {
        if (!colors) return;
        paint(canvas.current, colors, phase.current);
    }, [canvas, colors]);

    useEffect(() => {
        // Without a gradient the phase keeps up with the steps, so a gradient chosen later starts where they are
        if (!colors) {
            phase.current = step;
            return;
        }
        if (phase.current === step) return;
        const from = phase.current;
        const start = performance.now();
        let frame = requestAnimationFrame(function move(now: number): void {
            const time = (now - start) / GRADIENT_STEP_DURATION_MS;
            phase.current = time >= 1 ? step : from + (step - from) * easeGradientStep(time);
            paint(canvas.current, colors, phase.current);
            if (time < 1) frame = requestAnimationFrame(move);
        });
        return () => cancelAnimationFrame(frame);
    }, [canvas, colors, step]);
}

interface WallpaperLookProps {
    look: ChatWallpaperLook;
    scheme: "light" | "dark";
    step: number;
    pattern: string;
}

/** One color scheme's version of a wallpaper. The style sheet shows the one of the current theme. */
function WallpaperLook({ look, scheme, step, pattern }: Readonly<WallpaperLookProps>): JSX.Element {
    const canvas = useRef<HTMLCanvasElement>(null);
    useGradient(canvas, look.mode === "ink" ? undefined : look.colors, step);

    const gradient = (style?: CSSProperties): JSX.Element => (
        <canvas ref={canvas} className={styles.gradient} width={GRADIENT_SIZE} height={GRADIENT_SIZE} style={style} />
    );

    switch (look.mode) {
        case "blend":
            return (
                <div
                    className={classNames(styles.look, styles.blend)}
                    data-scheme={scheme}
                    style={{ backgroundColor: getAverageColor(look.colors) }}
                >
                    {gradient()}
                    <div className={styles.pattern} style={{ maskImage: pattern, opacity: look.strength }} />
                </div>
            );
        case "cutout":
            return (
                <div className={classNames(styles.look, styles.cutout)} data-scheme={scheme}>
                    {gradient({ opacity: look.strength })}
                    <div
                        className={styles.cover}
                        style={{ maskImage: `${pattern}, linear-gradient(#000 0 0)`, backgroundColor: look.fill }}
                    />
                </div>
            );
        case "ink":
            return (
                <div className={classNames(styles.look, styles.ink)} data-scheme={scheme}>
                    <div
                        className={styles.pattern}
                        style={{ maskImage: pattern, backgroundColor: look.ink, opacity: look.strength }}
                    />
                </div>
            );
    }
}

/**
 * A chat wallpaper filling its positioned container: a four-color gradient with Telegram's doodle pattern over it, in
 * the version for the current theme's color scheme. The pattern is a tile of a fixed size, repeated from the middle, so
 * it is drawn once for each screen density rather than again for every size of the container.
 */
export function WallpaperLayer({
    preset,
    step,
    patternUrl,
    patternSize,
    className,
    style,
    ...rest
}: Readonly<WallpaperLayerProps>): JSX.Element {
    const pattern = `url("${patternUrl}")`;
    return (
        <div
            {...rest}
            className={classNames(styles.layer, className)}
            style={{ ...style, ["--wallpaper-pattern-size" as string]: `${patternSize}px` }}
            aria-hidden={true}
        >
            <WallpaperLook look={preset.light} scheme="light" step={step} pattern={pattern} />
            <WallpaperLook look={preset.dark} scheme="dark" step={step} pattern={pattern} />
        </div>
    );
}
