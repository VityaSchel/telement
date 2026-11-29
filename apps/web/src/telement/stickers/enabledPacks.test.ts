/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";
import { type MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";

import { enabledPackRefs, readEnabledRooms } from "./enabledPacks";

const clientWith = (accountData: Record<string, unknown>): MatrixClient =>
    ({
        getAccountData: (type: string) =>
            type in accountData ? new MatrixEvent({ type, content: accountData[type] as object }) : undefined,
    }) as unknown as MatrixClient;

describe("readEnabledRooms", () => {
    it("merges both names' lists, the stable entry's keys winning", () => {
        const client = clientWith({
            "m.image_pack.rooms": {
                rooms: { "!a:example.org": { cats: { "com.enovale.msc4377.order": "b", "org.example.kept": 1 } } },
            },
            "im.ponies.emote_rooms": {
                rooms: {
                    "!a:example.org": { cats: { "com.enovale.msc4377.order": "a", "org.example.other": 2 }, dogs: {} },
                    "!b:example.org": {},
                },
            },
        });

        expect(readEnabledRooms(client)).toEqual({
            "!a:example.org": {
                cats: { "com.enovale.msc4377.order": "b", "org.example.kept": 1, "org.example.other": 2 },
                dogs: {},
            },
            "!b:example.org": {},
        });
    });

    it("reads nothing from missing or malformed account data", () => {
        expect(readEnabledRooms(clientWith({}))).toEqual({});
        expect(
            readEnabledRooms(
                clientWith({
                    "m.image_pack.rooms": { rooms: ["!a:example.org"] },
                    "im.ponies.emote_rooms": { rooms: { "!a:example.org": ["cats"], "!b:example.org": { dogs: 1 } } },
                }),
            ),
        ).toEqual({ "!b:example.org": { dogs: {} } });
    });
});

describe("enabledPackRefs", () => {
    it("lists each pack with its order, skipping rooms listed without packs", () => {
        expect(
            enabledPackRefs({
                "!a:example.org": {
                    cats: { "com.enovale.msc4377.order": "a" },
                    // Not a string, so no order
                    dogs: { "com.enovale.msc4377.order": 3 as unknown as string },
                },
                "!b:example.org": {},
            }),
        ).toEqual([
            { roomId: "!a:example.org", stateKey: "cats", order: "a" },
            { roomId: "!a:example.org", stateKey: "dogs", order: undefined },
        ]);
    });
});
