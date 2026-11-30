/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import classNames from "classnames";

import styles from "./StickerImage.module.css";

/**
 * How animated stickers move, as in Telegram: they loop, they show their first frame and play while hovered (looping
 * turned off), or they stay on their first frame (the system asks for reduced motion).
 */
export type StickerAnimation = "loop" | "hover" | "still";

/**
 * A sticker as the sticker views show it.
 */
export interface StickerItem {
    /** Unique among the stickers a view shows at once. */
    id: string;
    /** The sticker's image, moving if it is animated. */
    src: string;
    /** The first frame of an animated sticker, shown while it doesn't play. Absent for a still sticker. */
    stillSrc?: string;
    /** What the sticker says, such as its emoji, for assistive technologies. */
    label: string;
}

interface StickerImageProps {
    sticker: StickerItem;
    animation: StickerAnimation;
    /** Whether the sticker is hovered or focused, which plays it when it plays on hover. */
    active?: boolean;
    className?: string;
}

/**
 * A sticker's image, fitted into the box it is given without cropping, still or moving as `animation` says.
 */
export function StickerImage({ sticker, animation, active, className }: Readonly<StickerImageProps>): JSX.Element {
    const moving = animation === "loop" || (animation === "hover" && active);
    const src = moving || !sticker.stillSrc ? sticker.src : sticker.stillSrc;
    return (
        <img
            className={classNames(styles.image, className)}
            src={src}
            alt=""
            draggable={false}
            loading="lazy"
            decoding="async"
        />
    );
}
