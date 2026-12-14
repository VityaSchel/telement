/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "test-utils-rtl";
import { mockPlatformPeg } from "test-utils";

import Modal from "../../Modal";
import ErrorDialog from "../../components/views/dialogs/ErrorDialog";
import QuestionDialog from "../../components/views/dialogs/QuestionDialog";
import type BasePlatform from "../../BasePlatform";
import { type MediaAccessStatus } from "../../BasePlatform";
import { showRecorderError } from "./showRecorderError";

describe("showRecorderError", () => {
    let platform: Partial<BasePlatform>;
    let createDialog: ReturnType<typeof vi.spyOn>;

    function dialog(): { component: unknown; title: string; text: string; button?: string } {
        const [component, props] = createDialog.mock.calls.at(-1)!;
        const { title, description, button } = props as {
            title: string;
            description: React.ReactElement;
            button?: string;
        };
        const { container, unmount } = render(description);
        const text = container.textContent!;
        unmount();
        return { component, title, text, button };
    }

    function electron(os: "Mac" | "Windows" | "Linux", status: Partial<Record<string, MediaAccessStatus>>): void {
        vi.spyOn(navigator, "userAgent", "get").mockReturnValue(`Mozilla/5.0 (${os}) Electron/44.10.2`);
        platform = {
            getHumanReadableName: () => "Electron Platform",
            getMediaAccessStatus: vi.fn(async (kind) => status[kind] ?? "granted"),
            canOpenMediaPrivacySettings: () => os === "Mac",
            openMediaPrivacySettings: vi.fn(async () => {}),
        };
        mockPlatformPeg(platform);
    }

    beforeEach(() => {
        createDialog = vi.spyOn(Modal, "createDialog").mockReturnValue({
            finished: Promise.resolve([true]),
            close: vi.fn(),
        } as never);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("on macOS asks to allow the camera in System Settings, and opens them", async () => {
        electron("Mac", { camera: "denied" });

        await showRecorderError("permission-denied");

        expect(dialog()).toEqual({
            component: QuestionDialog,
            title: "Allow the camera and microphone",
            text: "Telement needs your camera and microphone to record video messages. Allow Telement in System Settings › Privacy & Security › Camera and Microphone, then try again.",
            button: "Open System Settings",
        });
        expect(platform.openMediaPrivacySettings).toHaveBeenCalledWith("camera");
    });

    it("opens the microphone's settings when only the microphone is denied", async () => {
        electron("Mac", { microphone: "denied" });

        await showRecorderError("permission-denied");

        expect(platform.openMediaPrivacySettings).toHaveBeenCalledWith("microphone");
    });

    it("says who to ask when something else restricts the camera", async () => {
        electron("Mac", { camera: "restricted" });

        await showRecorderError("permission-denied");

        expect(dialog()).toMatchObject({
            component: ErrorDialog,
            text: expect.stringContaining("Ask whoever manages"),
        });
    });

    it("on Windows points at the switch for desktop apps", async () => {
        electron("Windows", { camera: "denied" });

        await showRecorderError("permission-denied");

        expect(dialog()).toMatchObject({
            component: ErrorDialog,
            text: expect.stringContaining("Allow desktop apps to use them in Settings › Privacy & security"),
        });
    });

    it("on Linux points at the desktop app's settings", async () => {
        electron("Linux", { camera: "denied" });

        await showRecorderError("permission-denied");

        expect(dialog()).toMatchObject({
            component: ErrorDialog,
            text: "Telement needs your camera and microphone to record video messages. Allow Telement to use them, then try again.",
        });
    });

    it("in a browser points at the site's settings", async () => {
        mockPlatformPeg({ getHumanReadableName: () => "Web Platform", getMediaAccessStatus: async () => "unknown" });

        await showRecorderError("permission-denied");

        expect(dialog()).toMatchObject({ component: ErrorDialog, text: expect.stringContaining("site settings") });
    });

    it.each([
        ["no-device", "Connect a camera and a microphone"],
        ["unsupported", "Video messages can't be recorded here"],
        ["failed", "Unable to start the camera"],
    ] as const)("explains %s", async (reason, title) => {
        await showRecorderError(reason);
        expect(dialog()).toMatchObject({ component: ErrorDialog, title });
    });
});
