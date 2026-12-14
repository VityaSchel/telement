/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";
import { gzipSync } from "fflate";

import { MAX_LOTTIE_DEPTH, MAX_LOTTIE_JSON_BYTES, MAX_TGS_BYTES, readTgs, TgsErrorReason } from "./tgs";
import { handmadeLottie, handmadeTgs } from "./__mocks__/handmadeLottie";

const gzipped = (text: string | Uint8Array): Blob =>
    new Blob([gzipSync(typeof text === "string" ? new TextEncoder().encode(text) : text)]);

const problem = (reason: TgsErrorReason): object => expect.objectContaining({ name: "TgsError", reason });

/** The hand-made animation with its fields changed as given. */
const lottie = (fields: Record<string, unknown>): Blob => handmadeTgs(undefined, { ...handmadeLottie(), ...fields });

/** A layer of the animation, as far as the tests reach into its transform. */
const layerAt = (data: Record<string, unknown>, index: number): { ks: Record<string, Record<string, unknown>> } =>
    (data.layers as Array<{ ks: Record<string, Record<string, unknown>> }>)[index];

describe("readTgs", () => {
    it("reads an animation as Telegram's TGS files hold it", async () => {
        const animation = await readTgs(handmadeTgs());

        expect(animation).toMatchObject({ width: 512, height: 512, frameRate: 60, frames: 120, duration: 2 });
        expect(animation.data).toMatchObject({ nm: "Telement test ball", layers: expect.any(Array) });
    });

    it("drops expressions, fonts, glyphs and segments, which would run code or load files", async () => {
        const data = handmadeLottie();
        const layer = layerAt(data, 1);
        layer.ks.p.x = "loadSomething(); thisComp.layer(1).position";
        layer.ks.o = { a: 0, k: 100, x: "var $bm_rt = eval('1')" };

        const { data: read } = await readTgs(
            handmadeTgs(undefined, {
                ...data,
                fonts: { list: [{ fName: "Font", fPath: "https://example.org/font.css", fOrigin: "g" }] },
                chars: [{ ch: "a", fFamily: "Font" }],
                segments: [{ time: 1 }],
            }),
        );

        expect(read).not.toHaveProperty("fonts");
        expect(read).not.toHaveProperty("chars");
        expect(read).not.toHaveProperty("segments");
        const readLayer = layerAt(read, 1);
        expect(readLayer.ks.p).not.toHaveProperty("x");
        expect(readLayer.ks.o).toEqual({ a: 0, k: 100 });
        // Split positions keep their own `x`, which is an object rather than an expression
        const split = handmadeLottie();
        layerAt(split, 0).ks.p = { s: true, x: { a: 0, k: 1 }, y: { a: 0, k: 2 } };
        const { data: kept } = await readTgs(handmadeTgs(undefined, split));
        expect(layerAt(kept, 0).ks.p.x).toEqual({ a: 0, k: 1 });
    });

    it.each([
        ["an image layer", { ty: 2, refId: "image_0" }],
        ["a text layer", { ty: 5, t: {} }],
        ["a sound", { ty: 6 }],
        ["a video", { ty: 9 }],
        ["a camera", { ty: 13 }],
        ["data", { ty: 15 }],
        ["a layer without a type", {}],
    ])("refuses %s, which Telegram doesn't allow", async (_, layer) => {
        await expect(readTgs(lottie({ layers: [...(handmadeLottie().layers as object[]), layer] }))).rejects.toEqual(
            problem(TgsErrorReason.Unsupported),
        );
    });

    it("refuses an asset that is a file to load, such as an image, and checks a composition's layers", async () => {
        const image = { id: "image_0", w: 10, h: 10, u: "https://example.org/", p: "cat.png", e: 0 };
        const footage = { id: "data_0", t: 3, p: "data.json" };
        const composition = { id: "comp_0", layers: handmadeLottie().layers };
        const sneaky = { id: "comp_1", layers: [{ ty: 2, refId: "image_0" }] };

        await expect(readTgs(lottie({ assets: [image] }))).rejects.toEqual(problem(TgsErrorReason.Unsupported));
        await expect(readTgs(lottie({ assets: [footage] }))).rejects.toEqual(problem(TgsErrorReason.Unsupported));
        await expect(readTgs(lottie({ assets: [composition, sneaky] }))).rejects.toEqual(
            problem(TgsErrorReason.Unsupported),
        );
        await expect(readTgs(lottie({ assets: [composition] }))).resolves.toMatchObject({ width: 512 });
    });

    it.each([
        ["wider than 512px", { w: 513 }, TgsErrorReason.TooBig],
        ["taller than 512px", { h: 1024 }, TgsErrorReason.TooBig],
        ["longer than 3 seconds", { op: 60 * 3 + 2 }, TgsErrorReason.TooLong],
        ["faster than 60 frames a second", { fr: 120, op: 120 }, TgsErrorReason.TooLong],
        ["without a size", { w: undefined }, TgsErrorReason.NotLottie],
        ["of a fractional size", { h: 100.5 }, TgsErrorReason.NotLottie],
        ["without a frame rate", { fr: 0 }, TgsErrorReason.NotLottie],
        ["ending before it starts", { ip: 10, op: 10 }, TgsErrorReason.NotLottie],
        ["without layers", { layers: undefined }, TgsErrorReason.NotLottie],
        ["of assets that aren't a list", { assets: {} }, TgsErrorReason.NotLottie],
    ])("refuses an animation %s", async (_, fields, reason) => {
        await expect(readTgs(lottie(fields))).rejects.toEqual(problem(reason));
    });

    it("lets an animation last 3 seconds and one frame, and counts it as 3 seconds", async () => {
        await expect(readTgs(lottie({ op: 181 }))).resolves.toMatchObject({ frames: 181, duration: 3 });
    });

    it.each([
        ["a file that isn't gzip", new Blob(["{}"])],
        ["a damaged gzip", new Blob([gzipSync(new TextEncoder().encode("{}")).slice(0, 12)])],
    ])("refuses %s", async (_, file) => {
        await expect(readTgs(file)).rejects.toEqual(problem(TgsErrorReason.NotGzip));
    });

    it.each([
        ["isn't JSON", gzipped("{ layers: [")],
        ["isn't UTF-8", gzipped(new Uint8Array([0x7b, 0xff, 0x7d]))],
        ["isn't an object", gzipped("[]")],
    ])("refuses JSON that %s", async (_, file) => {
        await expect(readTgs(file)).rejects.toEqual(problem(TgsErrorReason.NotLottie));
    });

    it("refuses a file larger than any TGS, before reading it", async () => {
        const huge = new Blob(["not read"]);
        Object.defineProperty(huge, "size", { value: MAX_TGS_BYTES + 1 });
        Object.defineProperty(huge, "arrayBuffer", { value: () => Promise.reject(new Error("read")) });

        await expect(readTgs(huge)).rejects.toEqual(problem(TgsErrorReason.TooLarge));
    });

    it("stops ungzipping a bomb as soon as it passes the cap on its JSON", async () => {
        // A few kilobytes of gzip that would ungzip to far more than the cap
        const bomb = gzipped(new Uint8Array(MAX_LOTTIE_JSON_BYTES * 4).fill(0x20));
        expect(bomb.size).toBeLessThan(MAX_TGS_BYTES);

        await expect(readTgs(bomb)).rejects.toEqual(problem(TgsErrorReason.TooLarge));
    });

    it("refuses JSON nested deeper than an animation's, without running out of stack", async () => {
        const deep = (depth: number): string => `${"[".repeat(depth)}${"]".repeat(depth)}`;
        const nested = (depth: number): Blob =>
            gzipped(JSON.stringify({ ...handmadeLottie(), nm: undefined }).replace(/}$/, `,"deep":${deep(depth)}}`));

        await expect(readTgs(nested(MAX_LOTTIE_DEPTH - 1))).resolves.toMatchObject({ width: 512 });
        await expect(readTgs(nested(MAX_LOTTIE_DEPTH))).rejects.toEqual(problem(TgsErrorReason.TooLarge));
        await expect(readTgs(nested(100_000))).rejects.toEqual(problem(TgsErrorReason.TooLarge));
    });
});
