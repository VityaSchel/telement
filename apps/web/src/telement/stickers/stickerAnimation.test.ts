/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";
import { EventType, MatrixEvent } from "matrix-js-sdk/src/matrix";

import SettingsStore from "../../settings/SettingsStore";
import {
    isAnimatedSticker,
    isVideoSticker,
    isVideoStickerEvent,
    stickerAnimation,
    stickerImageUrl,
} from "./stickerAnimation";

const event = (type: string, mimetype: string): MatrixEvent =>
    new MatrixEvent({ type, content: { url: "mxc://example.org/a", info: { mimetype } } });

describe("stickerAnimation", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each([
        [false, true, "loop"],
        [false, false, "hover"],
        [true, true, "still"],
        [true, false, "still"],
    ])("with reduced motion %s and looping %s, animated and video stickers move as %s", (reduce, loop, animation) => {
        vi.spyOn(window, "matchMedia").mockReturnValue({ matches: reduce } as MediaQueryList);
        vi.spyOn(SettingsStore, "getValue").mockReturnValue(loop);

        expect(stickerAnimation()).toBe(animation);
    });
});

describe("video stickers", () => {
    it("are stickers whose file is a video, whatever their flags say", () => {
        expect(isVideoSticker({ mimetype: "video/webm" })).toBe(true);
        expect(isVideoSticker({ mimetype: "video/mp4", is_animated: false })).toBe(true);
        expect(isVideoSticker({ mimetype: "image/webp", is_animated: true })).toBe(false);
        expect(isVideoSticker({})).toBe(false);
        expect(isVideoSticker(undefined)).toBe(false);
        expect(isAnimatedSticker({ mimetype: "video/webm", is_animated: true })).toBe(true);
    });

    it("are told in the timeline by their event's type and file", () => {
        expect(isVideoStickerEvent(event(EventType.Sticker, "video/webm"))).toBe(true);
        expect(isVideoStickerEvent(event(EventType.Sticker, "image/webp"))).toBe(false);
        expect(isVideoStickerEvent(event(EventType.RoomMessage, "video/webm"))).toBe(false);
    });

    it("stand for their pack as the still they carry, and as nothing without one", () => {
        const url = "mxc://example.org/dance";
        expect(stickerImageUrl({ url, info: { mimetype: "image/gif" } })).toBe(url);
        expect(
            stickerImageUrl({ url, info: { mimetype: "video/webm", thumbnail_url: "mxc://example.org/still" } }),
        ).toBe("mxc://example.org/still");
        expect(stickerImageUrl({ url, info: { mimetype: "video/webm", thumbnail_url: url } })).toBeUndefined();
        expect(stickerImageUrl({ url, info: { mimetype: "video/webm" } })).toBeUndefined();
    });
});
