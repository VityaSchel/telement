/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";
import { MatrixEvent } from "matrix-js-sdk/src/matrix";

import { getComposerReply, setComposerReply } from "./composerReplies";

describe("composerReplies", () => {
    it("keeps each composer's reply apart by room and thread, until it replies to none", () => {
        const event = new MatrixEvent({ type: "m.room.message", event_id: "$reply" });
        const inThread = new MatrixEvent({ type: "m.room.message", event_id: "$threadReply" });

        setComposerReply("!a:example.org", null, event);
        setComposerReply("!a:example.org", "$root", inThread);

        expect(getComposerReply("!a:example.org")).toBe(event);
        expect(getComposerReply("!a:example.org", "$root")).toBe(inThread);
        expect(getComposerReply("!b:example.org")).toBeUndefined();

        setComposerReply("!a:example.org", undefined);
        expect(getComposerReply("!a:example.org", null)).toBeUndefined();
        expect(getComposerReply("!a:example.org", "$root")).toBe(inThread);
        setComposerReply("!a:example.org", "$root");
    });
});
