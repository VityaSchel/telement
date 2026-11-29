/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import React from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { TooltipProvider } from "@vector-im/compound-web";
import { createClient, MatrixEvent, RoomMember } from "matrix-js-sdk/src/matrix";
import compoundBase from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-base.css?raw";
import compoundSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-semantic.css?raw";
import compoundDarkTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-dark-base.css?raw";
import compoundDarkSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-dark-semantic.css?raw";
import compoundStyles from "@vector-im/compound-web/dist/style.css?raw";
import type { I18nApi as I18nApiType, I18nContext as I18nContextType } from "@element-hq/web-shared-components";

import type ImageViewType from "./ImageView";
import fontSizes from "../../../../res/css/_font-sizes.pcss?raw";
import focusRing from "../../../../res/css/telement/FocusRing.pcss?raw";
import imageViewStyles from "../../../../res/css/views/elements/_ImageView.pcss?raw";
import lightTheme from "../../../../res/themes/light/css/_light.pcss?raw";
import { toBrowserCss } from "../../../test/telement/browserCss";

// The module API loads the SDK context in the background. Its imports reach opus-recorder's worker scripts, which these
// tests can't import, so the load would fail with an unhandled error during a later test.
vi.mock("../../../contexts/SDKContextClass", () => ({ SDKContextClass: { instance: {} } }));

let ImageView: typeof ImageViewType;
let I18nContext: typeof I18nContextType;
let i18n: I18nApiType;
let stylesheet: HTMLStyleElement;
let root: Root | undefined;

/** A picture from Alice, whose name the viewer's top bar shows beside her avatar. */
function pictureFromAlice(): MatrixEvent {
    const event = new MatrixEvent({
        event_id: "$picture",
        room_id: "!room:example.org",
        sender: "@alice:example.org",
        type: "m.room.message",
        content: { msgtype: "m.image", body: "photo.png", url: "mxc://example.org/photo" },
        origin_server_ts: new Date(2026, 10, 29, 12, 0).getTime(),
    });
    event.sender = new RoomMember("!room:example.org", "@alice:example.org");
    event.sender.name = "Alice";
    return event;
}

/** The viewer for Alice's picture, once the focus lock has moved the focus to its first control. */
async function renderViewer(onFinished = (): void => {}): Promise<HTMLElement> {
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    flushSync(() =>
        root!.render(
            <I18nContext.Provider value={i18n}>
                <TooltipProvider>
                    <ImageView
                        src="data:image/png;base64,"
                        name="photo.png"
                        mxEvent={pictureFromAlice()}
                        onFinished={onFinished}
                    />
                </TooltipProvider>
            </I18nContext.Provider>,
        ),
    );
    const viewer = document.querySelector<HTMLElement>("[role=dialog]")!;
    await expect.poll(() => viewer.contains(document.activeElement)).toBe(true);
    return viewer;
}

function senderName(viewer: HTMLElement): HTMLElement {
    return [...viewer.querySelectorAll<HTMLElement>("div")].find((element) => element.textContent === "Alice")!;
}

describe("ImageView", () => {
    beforeAll(async () => {
        // The shared components' emoji dependency reads Node's `process`, which only their own tests polyfill
        Object.assign(globalThis, { process: { env: {} } });
        const sharedComponents = await import("@element-hq/web-shared-components");
        I18nContext = sharedComponents.I18nContext;
        i18n = new sharedComponents.I18nApi();
        ({ default: ImageView } = await import("./ImageView"));
        const { MatrixClientPeg } = await import("../../../MatrixClientPeg");
        // A client that never connects, which only turns the picture's and the avatar's addresses into URLs
        const client = createClient({ baseUrl: "https://matrix.example.org", userId: "@me:example.org" });
        vi.spyOn(MatrixClientPeg, "get").mockReturnValue(client);
        vi.spyOn(MatrixClientPeg, "safeGet").mockReturnValue(client);
        stylesheet = document.createElement("style");
        stylesheet.textContent = `
            @layer compound-tokens, compound-web, app-web;
            @layer compound-tokens {
                ${focusRing} ${compoundBase} ${compoundSemantic} ${compoundDarkTheme} ${compoundDarkSemantic}
            }
            @layer compound-web { ${compoundStyles} }
            @layer app-web { ${toBrowserCss(imageViewStyles, fontSizes, lightTheme)} }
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

    it("keeps the focus in the viewer when the sender's name is clicked, so Escape still closes it", async () => {
        const onFinished = vi.fn<() => void>();
        const viewer = await renderViewer(onFinished);

        await userEvent.click(senderName(viewer));
        expect(viewer.contains(document.activeElement)).toBe(true);
        await userEvent.keyboard("{Escape}");

        expect(onFinished).toHaveBeenCalledTimes(1);
    });

    it("draws no focus ring around itself when a key is pressed after a click on the sender's name", async () => {
        const viewer = await renderViewer();

        await userEvent.click(senderName(viewer));
        await userEvent.keyboard("{ArrowDown}");

        expect(viewer).toHaveFocus();
        expect(viewer.matches(":focus-visible")).toBe(true);
        expect(getComputedStyle(viewer).outlineStyle).toBe("none");

        // Its controls still show the app's ring
        await userEvent.tab();
        expect(viewer).toContainElement(document.activeElement as HTMLElement);
        expect(document.activeElement).not.toBe(viewer);
        expect(getComputedStyle(document.activeElement!).outlineStyle).toBe("solid");
    });
});
