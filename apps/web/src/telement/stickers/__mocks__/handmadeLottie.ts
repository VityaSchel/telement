/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { gzipSync } from "fflate";

/*
 * A small Lottie animation made by hand for Telement's tests, a few shapes on a transparent background: a blue ball
 * bouncing over its half-transparent shadow, which shrinks as the ball rises, and an orange stroke running around them
 * along a rounded square. Nothing in it comes from anyone else's artwork.
 */

/** The ball's blue, Telement's accent. */
export const BALL_COLOR = [0x24 / 255, 0x81 / 255, 0xcc / 255, 1];
/** The shadow's opacity, in percent, which makes the pixels under the ball half transparent. */
export const SHADOW_OPACITY = 40;

interface HandmadeLottieOptions {
    width?: number;
    height?: number;
    frameRate?: number;
    seconds?: number;
}

const still = (value: unknown): { a: 0; k: unknown } => ({ a: 0, k: value });

/** A layer's transform, not moving unless given keyframes. */
function transform(position: unknown, more: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        o: still(100),
        r: still(0),
        p: position,
        a: still([0, 0, 0]),
        s: still([100, 100, 100]),
        ...more,
    };
}

/** A shape group's own transform, which every group ends with. */
const groupTransform = {
    ty: "tr",
    p: still([0, 0]),
    a: still([0, 0]),
    s: still([100, 100]),
    r: still(0),
    o: still(100),
};

/** Keyframes between values, easing in and out, looping back to the first. */
function keyframes(values: number[][], frames: number): unknown {
    const ease = { i: { x: [0.5], y: [1] }, o: { x: [0.5], y: [0] } };
    const step = frames / (values.length - 1);
    return {
        a: 1,
        k: values.map((value, index) => ({ t: Math.round(index * step), s: value, ...ease })),
    };
}

function shapeLayer(index: number, name: string, frames: number, ks: unknown, shapes: unknown[]): unknown {
    return { ddd: 0, ind: index, ty: 4, nm: name, sr: 1, ks, ao: 0, shapes, ip: 0, op: frames, st: 0, bm: 0 };
}

/**
 * The animation as Lottie JSON, as Telegram's TGS files hold it: by default 512×512, 60 frames a second, 2 seconds.
 */
export function handmadeLottie({
    width = 512,
    height = 512,
    frameRate = 60,
    seconds = 2,
}: HandmadeLottieOptions = {}): Record<string, unknown> {
    const frames = Math.round(frameRate * seconds);
    const side = Math.min(width, height);
    const centerX = width / 2;
    const floor = height / 2 + side * 0.3;
    const ball = side * 0.3;

    const shadow = shapeLayer(
        3,
        "shadow",
        frames,
        transform(still([centerX, floor, 0]), {
            s: keyframes(
                [
                    [100, 100, 100],
                    [55, 55, 100],
                    [100, 100, 100],
                ],
                frames,
            ),
        }),
        [
            {
                ty: "gr",
                it: [
                    { ty: "el", p: still([0, 0]), s: still([ball * 1.1, ball * 0.25]), d: 1 },
                    { ty: "fl", c: still([0, 0, 0, 1]), o: still(SHADOW_OPACITY), r: 1 },
                    groupTransform,
                ],
            },
        ],
    );
    const bouncing = shapeLayer(
        2,
        "ball",
        frames,
        transform(
            keyframes(
                [
                    [centerX, floor - ball / 2, 0],
                    [centerX, floor - ball / 2 - side * 0.35, 0],
                    [centerX, floor - ball / 2, 0],
                ],
                frames,
            ),
        ),
        [
            {
                ty: "gr",
                it: [
                    { ty: "el", p: still([0, 0]), s: still([ball, ball]), d: 1 },
                    { ty: "fl", c: still(BALL_COLOR), o: still(100), r: 1 },
                    groupTransform,
                ],
            },
        ],
    );
    const ring = shapeLayer(1, "ring", frames, transform(still([centerX, height / 2, 0])), [
        {
            ty: "gr",
            it: [
                { ty: "rc", p: still([0, 0]), s: still([side * 0.8, side * 0.8]), r: still(side * 0.12), d: 1 },
                { ty: "st", c: still([0.96, 0.62, 0.11, 1]), o: still(100), w: still(side * 0.03), lc: 2, lj: 2 },
                { ty: "tm", s: still(0), e: still(40), o: keyframes([[0], [360]], frames), m: 1 },
                groupTransform,
            ],
        },
    ]);

    return {
        tgs: 1,
        v: "5.7.0",
        fr: frameRate,
        ip: 0,
        op: frames,
        w: width,
        h: height,
        nm: "Telement test ball",
        ddd: 0,
        assets: [],
        layers: [ring, bouncing, shadow],
    };
}

/** The colors {@link flashingLottie} switches between, every 0.4 seconds. */
export const FLASH_COLORS = [
    [0.05, 0.05, 0.05, 1],
    [0.95, 0.9, 0.2, 1],
    [0.1, 0.3, 0.9, 1],
    [1, 1, 1, 1],
    [0.8, 0.1, 0.1, 1],
];

/**
 * An opaque rounded square on a transparent ground whose color switches at once every 0.4 seconds, for 2 seconds at
 * 60 frames a second. A switch changes the picture a lot and its alpha not at all, so that Chromium's encoder starts a
 * key frame for the picture and not for the alpha.
 */
export function flashingLottie(): Record<string, unknown> {
    const frames = 120;
    return {
        v: "5.5.2",
        fr: 60,
        ip: 0,
        op: frames,
        w: 512,
        h: 512,
        ddd: 0,
        assets: [],
        layers: [
            shapeLayer(1, "square", frames, transform(still([256, 256, 0])), [
                {
                    ty: "gr",
                    it: [
                        { ty: "rc", d: 1, s: still([400, 400]), p: still([0, 0]), r: still(40) },
                        {
                            ty: "fl",
                            o: still(100),
                            r: 1,
                            c: { a: 1, k: FLASH_COLORS.map((color, index) => ({ t: index * 24, s: color, h: 1 })) },
                        },
                        groupTransform,
                    ],
                },
            ]),
        ],
    };
}

/** The animation as a TGS file: its JSON, gzipped. */
export function handmadeTgs(options?: HandmadeLottieOptions, lottie = handmadeLottie(options)): Blob {
    const json = new TextEncoder().encode(JSON.stringify(lottie));
    return new Blob([gzipSync(json)], { type: "application/x-tgsticker" });
}
