/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";
import { MatrixEvent } from "matrix-js-sdk/src/matrix";

import { getInfoDurationSeconds } from "./getInfoDurationSeconds";

const message = (content: Record<string, unknown>): MatrixEvent =>
    new MatrixEvent({ type: "m.room.message", content: { msgtype: "m.audio", body: "song.mp3", ...content } });

describe("getInfoDurationSeconds", () => {
    it("is the message's duration in seconds", () => {
        expect(getInfoDurationSeconds(message({ info: { duration: 65_500 } }))).toBe(65.5);
    });

    it.each([
        ["no info", {}],
        ["no duration", { info: { size: 100 } }],
        ["a duration that is not a number", { info: { duration: "long" } }],
        ["a negative duration", { info: { duration: -1000 } }],
    ])("is 0 for a message with %s", (_, content) => {
        expect(getInfoDurationSeconds(message(content))).toBe(0);
    });
});
