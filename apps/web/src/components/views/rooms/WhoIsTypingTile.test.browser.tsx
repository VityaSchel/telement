/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import React from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { createClient, type MatrixClient, Room, RoomMember } from "matrix-js-sdk/src/matrix";
import compoundBase from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-base.css?raw";
import compoundSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-semantic.css?raw";
import compoundLightTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-base.css?raw";
import compoundLightSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-light-semantic.css?raw";
import compoundStyles from "@vector-im/compound-web/dist/style.css?raw";

import type WhoIsTypingTileType from "./WhoIsTypingTile";
import fontSizes from "../../../../res/css/_font-sizes.pcss?raw";
import whoIsTypingTileStyles from "../../../../res/css/views/rooms/_WhoIsTypingTile.pcss?raw";
import lightTheme from "../../../../res/themes/light/css/_light.pcss?raw";
import { toBrowserCss } from "../../../test/telement/browserCss";

// The module API loads the SDK context in the background. Its imports reach opus-recorder's worker scripts, which these
// tests can't import, so the load would fail with an unhandled error during a later test.
vi.mock("../../../contexts/SDKContextClass", () => ({ SDKContextClass: { instance: {} } }));

vi.mock("../../../customisations/Media", () => ({
    mediaFromMxc: () => ({ getThumbnailOfSourceHttp: pictureUrl }),
}));

const ROOM_ID = "!room:example.org";
const MY_USER_ID = "@me:example.org";

let WhoIsTypingTile: typeof WhoIsTypingTileType;
let client: MatrixClient;
let stylesheet: HTMLStyleElement;
let root: Root | undefined;

/** A square picture to stand for everyone's avatar. */
function pictureUrl(): string {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 48;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#2481cc";
    context.fillRect(0, 0, 48, 48);
    return canvas.toDataURL("image/png");
}

/** A room in which the given people, each with a picture for an avatar, are typing. */
function roomWithTypists(names: string[]): Room {
    const room = new Room(ROOM_ID, client, MY_USER_ID);
    for (const name of names) {
        const member = new RoomMember(ROOM_ID, `@${name.toLowerCase()}:example.org`);
        member.name = name;
        member.typing = true;
        vi.spyOn(member, "getMxcAvatarUrl").mockReturnValue(`mxc://example.org/${name}`);
        room.currentState.members[member.userId] = member;
    }
    return room;
}

/** The typing notice for `names` in a timeline of the given layout, once the avatars' pictures have loaded. */
async function renderNotice(names: string[], layout: "group" | "bubble"): Promise<HTMLElement> {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    flushSync(() =>
        root!.render(
            <div className="mx_RoomView_body" data-layout={layout} style={{ width: 640 }}>
                <ol className="mx_RoomView_MessageList">
                    <WhoIsTypingTile room={roomWithTypists(names)} />
                </ol>
            </div>,
        ),
    );
    const notice = container.querySelector<HTMLElement>(".mx_WhoIsTypingTile")!;
    await expect
        .poll(() => [...notice.querySelectorAll("img")].filter((image) => image.naturalWidth > 0).length)
        .toBe(Math.min(names.length, 2));
    return notice;
}

function verticalCenter(element: Element): number {
    const { top, bottom } = element.getBoundingClientRect();
    return (top + bottom) / 2;
}

describe("WhoIsTypingTile", () => {
    beforeAll(async () => {
        // The emoji data the app imports reads Node's `process`
        Object.assign(globalThis, { process: { env: {} } });
        ({ default: WhoIsTypingTile } = await import("./WhoIsTypingTile"));
        const { MatrixClientPeg } = await import("../../../MatrixClientPeg");
        client = createClient({ baseUrl: "https://matrix.example.org", userId: MY_USER_ID });
        vi.spyOn(MatrixClientPeg, "get").mockReturnValue(client);
        vi.spyOn(MatrixClientPeg, "safeGet").mockReturnValue(client);
        stylesheet = document.createElement("style");
        stylesheet.textContent = `
            @layer compound-tokens, compound-web, app-web;
            @layer compound-tokens {
                ${compoundBase} ${compoundSemantic} ${compoundLightTheme} ${compoundLightSemantic}
            }
            @layer compound-web { ${compoundStyles} }
            @layer app-web {
                body { font: var(--cpd-font-body-md-regular); }
                ${toBrowserCss(whoIsTypingTileStyles, fontSizes, lightTheme)}
            }
        `;
        document.head.append(stylesheet);
    });

    afterAll(() => {
        stylesheet.remove();
        vi.restoreAllMocks();
    });

    afterEach(() => {
        root?.unmount();
        root = undefined;
        document.body.innerHTML = "";
    });

    it.each(["group", "bubble"] as const)("centers the label on the avatar in the %s layout", async (layout) => {
        const notice = await renderNotice(["Alice"], layout);
        const avatar = notice.querySelector(".mx_WhoIsTypingTile_avatars > *")!;
        const label = notice.querySelector(".mx_WhoIsTypingTile_label")!;

        expect(avatar.getBoundingClientRect().height).toBe(24);
        expect(verticalCenter(label)).toBeCloseTo(verticalCenter(avatar), 0);
    });

    it("centers the label on the avatars and the count of more typists", async () => {
        const notice = await renderNotice(["Alice", "Bob", "Carol", "Dan"], "group");
        const label = notice.querySelector(".mx_WhoIsTypingTile_label")!;
        const avatars = [...notice.querySelectorAll(".mx_WhoIsTypingTile_avatars > *")];

        expect(avatars).toHaveLength(3);
        expect(avatars[2]).toHaveTextContent("+2");
        for (const avatar of avatars) {
            expect(verticalCenter(avatar)).toBeCloseTo(verticalCenter(label), 0);
        }
    });
});
