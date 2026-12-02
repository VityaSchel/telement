/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { Gunzip } from "fflate";

/*
 * Reads a Telegram animated sticker: a TGS file, gzipped Lottie JSON (an After Effects animation as data). Every file
 * is untrusted, so it is checked within caps before anything renders it, and only what Telegram's own format allows is
 * kept: no images, fonts, text, sounds or expressions, nothing that would make the renderer load a file or run code.
 */

/** The largest TGS file read: twice Telegram's 64 KB. */
export const MAX_TGS_BYTES = 128 * 1024;

/** The most its JSON may take once ungzipped, far more than Telegram's 64 KB of gzip ever holds. */
export const MAX_LOTTIE_JSON_BYTES = 2 * 1024 * 1024;

/** How deeply its JSON may nest: a sticker's groups nest a few levels, each two deep. */
export const MAX_LOTTIE_DEPTH = 64;

/** The longest side of an animation: Telegram's are 512×512, its custom emoji 100×100. */
export const MAX_LOTTIE_SIDE = 512;

/** The most frames a second: Telegram's animations play at 30 or 60. */
export const MAX_LOTTIE_FRAME_RATE = 60;

/** The longest an animation may last, in seconds, as on Telegram. */
export const MAX_LOTTIE_SECONDS = 3;

/** The size of each piece of the gzip that is ungzipped, so that the output can't jump far past its cap. */
const GUNZIP_STEP = 1024;

/**
 * The layer types Telegram's animations use: a composition of other layers, a solid colour, an empty parent and
 * shapes. The others, images, text, sound, video, cameras and data, are refused.
 */
const ALLOWED_LAYER_TYPES = new Set([0, 1, 3, 4]);

/**
 * Why a TGS file can't be rendered.
 */
export enum TgsError {
    /** Not gzip, or a damaged one. */
    NotGzip = "not_gzip",
    /** Above a cap on the file, its JSON or its nesting. */
    TooLarge = "too_large",
    /** Not JSON, or not an animation as Lottie describes one. */
    NotLottie = "not_lottie",
    /** Wider or taller than {@link MAX_LOTTIE_SIDE}. */
    TooBig = "too_big",
    /** Longer than {@link MAX_LOTTIE_SECONDS}, or faster than {@link MAX_LOTTIE_FRAME_RATE}. */
    TooLong = "too_long",
    /** A layer or asset beyond what Telegram allows, such as an image, text or sound. */
    Unsupported = "unsupported",
}

/**
 * A TGS file that can't be rendered, and why.
 */
export class TgsProblem extends Error {
    public constructor(
        public readonly reason: TgsError,
        detail?: string,
    ) {
        super(`The animation can't be rendered: ${reason}${detail ? ` (${detail})` : ""}`);
        this.name = "TgsProblem";
    }
}

/**
 * An animation read from a TGS file, checked and stripped down to what Telegram allows.
 */
export interface TgsAnimation {
    /** The Lottie JSON, as the renderer takes it. */
    data: Record<string, unknown>;
    width: number;
    height: number;
    /** Its frames a second. */
    frameRate: number;
    /** How many of its frames it plays, from its first. */
    frames: number;
    /** How long it lasts, in seconds. */
    duration: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Ungzips the file's bytes, stopping as soon as the output would pass {@link MAX_LOTTIE_JSON_BYTES}. */
function gunzip(bytes: Uint8Array): Uint8Array {
    if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) throw new TgsProblem(TgsError.NotGzip);
    const chunks: Uint8Array[] = [];
    let total = 0;
    const stream = new Gunzip((chunk) => {
        total += chunk.length;
        if (total > MAX_LOTTIE_JSON_BYTES) throw new TgsProblem(TgsError.TooLarge, "ungzipped");
        chunks.push(chunk);
    });
    try {
        for (let start = 0; start < bytes.length; start += GUNZIP_STEP) {
            stream.push(bytes.subarray(start, start + GUNZIP_STEP), start + GUNZIP_STEP >= bytes.length);
        }
    } catch (e) {
        if (e instanceof TgsProblem) throw e;
        throw new TgsProblem(TgsError.NotGzip);
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        out.set(chunk, offset);
        offset += chunk.length;
    }
    return out;
}

/**
 * Checks the nesting of the JSON, and drops what could make the renderer run code: expressions, which Lottie keeps as
 * strings in `x`. The renderer Telement uses can't run them either way. Walks without recursion, so that no nesting
 * runs out of stack before the cap is reached.
 */
function checkNesting(root: Record<string, unknown>): void {
    const stack: Array<{ value: unknown; depth: number }> = [{ value: root, depth: 1 }];
    while (stack.length > 0) {
        const { value, depth } = stack.pop()!;
        if (depth > MAX_LOTTIE_DEPTH) throw new TgsProblem(TgsError.TooLarge, "nesting");
        if (Array.isArray(value)) {
            for (const item of value)
                if (typeof item === "object" && item !== null) stack.push({ value: item, depth: depth + 1 });
        } else if (isRecord(value)) {
            if (typeof value.x === "string") delete value.x;
            for (const item of Object.values(value)) {
                if (typeof item === "object" && item !== null) stack.push({ value: item, depth: depth + 1 });
            }
        }
    }
}

/** Refuses a list of layers holding a type Telegram doesn't allow. */
function checkLayers(layers: unknown): void {
    if (!Array.isArray(layers)) throw new TgsProblem(TgsError.NotLottie, "layers");
    for (const layer of layers) {
        if (!isRecord(layer) || !ALLOWED_LAYER_TYPES.has(layer.ty as number)) {
            throw new TgsProblem(TgsError.Unsupported, `layer type ${isRecord(layer) ? String(layer.ty) : "?"}`);
        }
    }
}

/**
 * Keeps only compositions among the assets: any other asset is a file to load, such as an image, and is refused, and
 * the fonts, glyphs and segments (more files of the animation to load) are dropped, as no layer may use them.
 */
function checkAssets(data: Record<string, unknown>): void {
    delete data.fonts;
    delete data.chars;
    delete data.segments;
    const { assets } = data;
    if (assets === undefined) return;
    if (!Array.isArray(assets)) throw new TgsProblem(TgsError.NotLottie, "assets");
    for (const asset of assets) {
        if (!isRecord(asset) || !Array.isArray(asset.layers)) throw new TgsProblem(TgsError.Unsupported, "asset");
        checkLayers(asset.layers);
    }
}

function isPositive(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Reads a TGS file: gzipped Lottie JSON within {@link MAX_TGS_BYTES}, at most {@link MAX_LOTTIE_JSON_BYTES} once
 * ungzipped and {@link MAX_LOTTIE_DEPTH} deep, at most {@link MAX_LOTTIE_SIDE} on its longest side, at most
 * {@link MAX_LOTTIE_FRAME_RATE} frames a second and {@link MAX_LOTTIE_SECONDS} long (with a frame to spare). Its layers
 * may only be shapes, solids, empty parents and compositions of those, as in Telegram's format, so that nothing in it
 * names a file to load; its fonts, glyphs, segments and expressions are dropped.
 *
 * @throws TgsProblem when the file can't be rendered
 */
export async function readTgs(file: Blob): Promise<TgsAnimation> {
    if (file.size > MAX_TGS_BYTES) throw new TgsProblem(TgsError.TooLarge, "file");
    const json = gunzip(new Uint8Array(await file.arrayBuffer()));

    let data: unknown;
    try {
        data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(json));
    } catch {
        throw new TgsProblem(TgsError.NotLottie, "JSON");
    }
    if (!isRecord(data)) throw new TgsProblem(TgsError.NotLottie);
    checkNesting(data);

    const { w: width, h: height, fr: frameRate, ip: inPoint, op: outPoint } = data;
    if (!isPositive(width) || !isPositive(height) || !Number.isInteger(width) || !Number.isInteger(height)) {
        throw new TgsProblem(TgsError.NotLottie, "size");
    }
    if (Math.max(width, height) > MAX_LOTTIE_SIDE) throw new TgsProblem(TgsError.TooBig);
    if (!isPositive(frameRate) || typeof inPoint !== "number" || typeof outPoint !== "number") {
        throw new TgsProblem(TgsError.NotLottie, "timing");
    }
    const frames = outPoint - inPoint;
    if (!Number.isFinite(frames) || frames <= 0) throw new TgsProblem(TgsError.NotLottie, "timing");
    if (frameRate > MAX_LOTTIE_FRAME_RATE || frames > MAX_LOTTIE_SECONDS * frameRate + 1) {
        throw new TgsProblem(TgsError.TooLong);
    }

    checkLayers(data.layers);
    checkAssets(data);
    return { data, width, height, frameRate, frames, duration: Math.min(frames / frameRate, MAX_LOTTIE_SECONDS) };
}
