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
import FocusLock from "react-focus-lock";
import { TooltipProvider } from "@vector-im/compound-web";
import compoundBase from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-base.css?raw";
import compoundSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-common-semantic.css?raw";
import compoundDarkTheme from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-dark-base.css?raw";
import compoundDarkSemantic from "@vector-im/compound-design-tokens/assets/web/css/cpd-theme-dark-semantic.css?raw";
import compoundStyles from "@vector-im/compound-web/dist/style.css?raw";
import sharedComponentsStyles from "@element-hq/web-shared-components/dist/element-web-shared-components.css?raw";
import type {
    MockViewModel as MockViewModelType,
    VideoLightboxView as VideoLightboxViewType,
    VideoLightboxViewActions,
    VideoLightboxViewSnapshot,
} from "@element-hq/web-shared-components";

// The package doesn't export its token stylesheet or its strings on their own
// eslint-disable-next-line no-restricted-imports
import telementTokens from "../../../../../packages/shared-components/src/telement/tokens.css?raw";
// eslint-disable-next-line no-restricted-imports
import sharedStrings from "../../../../../packages/shared-components/src/i18n/strings/en_EN.json";
import commonStyles from "../../../res/css/_common.pcss?raw";
import fontSizes from "../../../res/css/_font-sizes.pcss?raw";
import lightTheme from "../../../res/themes/light/css/_light.pcss?raw";
import { toBrowserCss } from "../../test/telement/browserCss";

const noop = (): void => {};

let stylesheet: HTMLStyleElement;
let root: Root | undefined;
let VideoLightboxView: typeof VideoLightboxViewType;
let MockViewModel: typeof MockViewModelType;

const snapshot: VideoLightboxViewSnapshot = {
    state: "READY",
    senderName: "Alice",
    senderId: "@alice:example.org",
    canViewSender: true,
    dateLabel: "Thu, Nov 12, 2026, 10:42 AM",
    dateHref: "#",
    playing: false,
    buffering: false,
    currentTime: 12,
    duration: 65,
    currentTimeLabel: "0:12",
    durationLabel: "1:05",
    volume: 1,
    muted: false,
    playbackRate: 1,
    speedMenuOpen: false,
    fullscreen: false,
    canFullscreen: true,
    canSave: true,
    saving: false,
    canForward: true,
    optionsOpen: false,
    highContrast: false,
    controlsVisible: true,
};

function createActions(): VideoLightboxViewActions {
    return {
        onClose: noop,
        onSaveClick: noop,
        onForwardClick: noop,
        onOptionsClick: noop,
        onSenderClick: noop,
        onDateClick: noop,
        onEscape: vi.fn<() => void>(),
        togglePlay: vi.fn<() => void>(),
        seekTo: noop,
        seekBackward: vi.fn<() => void>(),
        seekForward: vi.fn<() => void>(),
        setVolume: noop,
        toggleMute: vi.fn<() => void>(),
        toggleFullscreen: vi.fn<() => void>(),
        toggleSpeedMenu: noop,
        closeSpeedMenu: noop,
        setPlaybackRate: noop,
        onMediaUpdate: noop,
        onMediaError: noop,
        onUserActivity: noop,
        setControlsHovered: noop,
        setControlsFocused: noop,
    };
}

/** The viewer in a 960 × 540 window, in the focus lock that VideoLightboxDialog puts it in. */
function renderViewer(): { viewer: HTMLElement; actions: VideoLightboxViewActions } {
    const container = document.createElement("div");
    container.className = "cpd-theme-light";
    container.style.cssText = "width: 960px; height: 540px; display: flex; --emoji-font-family: ''";
    document.body.append(container);
    const actions = createActions();
    const vm = Object.assign(new MockViewModel<VideoLightboxViewSnapshot>(snapshot), actions);
    root = createRoot(container);
    flushSync(() =>
        root!.render(
            <TooltipProvider>
                <FocusLock returnFocus={true} lockProps={{ style: { display: "contents" } }}>
                    <VideoLightboxView vm={vm} />
                </FocusLock>
            </TooltipProvider>,
        ),
    );
    return { viewer: document.querySelector<HTMLElement>("[role=dialog]")!, actions };
}

function textElement(viewer: HTMLElement, text: string): HTMLElement {
    return [...viewer.querySelectorAll<HTMLElement>("span")].find((span) => span.textContent === text)!;
}

describe("video viewer", () => {
    beforeAll(async () => {
        // The package's emoji dependency reads Node's `process`, which only the package's own tests polyfill
        Object.assign(globalThis, { process: { env: {} } });
        const sharedComponents = await import("@element-hq/web-shared-components");
        ({ VideoLightboxView, MockViewModel } = sharedComponents);
        sharedComponents.registerTranslations("en", sharedStrings);
        stylesheet = document.createElement("style");
        stylesheet.textContent = `
            @layer compound-tokens, compound-web, shared-components, app-web;
            @layer compound-tokens { ${compoundBase} ${compoundSemantic} ${compoundDarkTheme} ${compoundDarkSemantic} }
            @layer compound-web { ${compoundStyles} }
            @layer shared-components { ${telementTokens} }
            ${sharedComponentsStyles}
            @layer app-web { ${toBrowserCss(commonStyles, fontSizes, lightTheme)} }
        `;
        document.head.append(stylesheet);
    });

    afterAll(() => {
        stylesheet.remove();
    });

    afterEach(() => {
        root?.unmount();
        root = undefined;
        document.body.innerHTML = "";
    });

    it.each([
        ["the sender's name", (viewer: HTMLElement): HTMLElement => textElement(viewer, "Alice")],
        ["the playback position", (viewer: HTMLElement): HTMLElement => textElement(viewer, "0:12")],
        ["the video", (viewer: HTMLElement): HTMLElement => viewer.querySelector("video")!],
    ])("keeps the focus in its lock when %s is clicked, so its keys still work", async (_target, target) => {
        const { viewer, actions } = renderViewer();
        await expect.poll(() => document.activeElement?.getAttribute("aria-label")).toBe("Play");

        await userEvent.click(target(viewer));
        expect(viewer.contains(document.activeElement)).toBe(true);
        // Clicking the video plays it, so count only what the keys do
        vi.clearAllMocks();
        await userEvent.keyboard(" {ArrowLeft}{ArrowRight}mf{Escape}");

        expect(actions.togglePlay).toHaveBeenCalledTimes(1);
        expect(actions.seekBackward).toHaveBeenCalledTimes(1);
        expect(actions.seekForward).toHaveBeenCalledTimes(1);
        expect(actions.toggleMute).toHaveBeenCalledTimes(1);
        expect(actions.toggleFullscreen).toHaveBeenCalledTimes(1);
        expect(actions.onEscape).toHaveBeenCalledTimes(1);
    });

    it("draws no focus ring around itself in the app's styles when a key is pressed after a click on the video", async () => {
        const { viewer } = renderViewer();
        await expect.poll(() => document.activeElement?.getAttribute("aria-label")).toBe("Play");

        await userEvent.click(viewer.querySelector("video")!);
        await userEvent.keyboard("m");

        expect(viewer).toHaveFocus();
        expect(viewer.matches(":focus-visible")).toBe(true);
        expect(getComputedStyle(viewer).outlineStyle).toBe("none");
    });
});
