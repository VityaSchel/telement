/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockPlatformPeg } from "test-utils";

import { type MediaAccessStatus } from "../../BasePlatform";
import MediaDeviceHandler, { MediaDeviceKindEnum } from "../../MediaDeviceHandler";
import { askForRecordingAccess, getRecordingAccess } from "./recordingAccess";
import { VideoNoteRecorderError } from "./VideoNoteRecorder";

describe("recordingAccess", () => {
    const getMediaAccessStatus = vi.fn<(kind: string) => Promise<MediaAccessStatus>>();
    const query = vi.fn<(permission: { name: string }) => Promise<{ state: PermissionState }>>();
    const getUserMedia = vi.fn<(constraints: MediaStreamConstraints) => Promise<MediaStream>>();

    /** Devices with these names, which browsers leave empty until the page may use them. */
    function mockDeviceNames(name: string): void {
        vi.spyOn(MediaDeviceHandler, "getDevices").mockResolvedValue({
            [MediaDeviceKindEnum.AudioInput]: [{ deviceId: "mic", label: name } as MediaDeviceInfo],
            [MediaDeviceKindEnum.VideoInput]: [{ deviceId: "camera", label: name } as MediaDeviceInfo],
            [MediaDeviceKindEnum.AudioOutput]: [],
        });
    }

    beforeEach(() => {
        getMediaAccessStatus.mockReset().mockResolvedValue("unknown");
        query.mockReset().mockResolvedValue({ state: "granted" });
        getUserMedia.mockReset();
        mockPlatformPeg({ getMediaAccessStatus });
        vi.stubGlobal("navigator", { permissions: { query }, mediaDevices: { getUserMedia } });
        mockDeviceNames("");
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it.each([
        ["granted", "granted"],
        ["not-determined", "ask"],
        ["denied", "denied"],
        ["restricted", "denied"],
    ] as const)("goes by the system where it can tell: %s", async (status, access) => {
        getMediaAccessStatus.mockResolvedValue(status);

        await expect(getRecordingAccess(["microphone"])).resolves.toBe(access);
        expect(query).not.toHaveBeenCalled();
    });

    it.each([
        ["granted", "granted"],
        ["prompt", "ask"],
        ["denied", "denied"],
    ] as const)("goes by the browser otherwise: %s", async (state, access) => {
        query.mockResolvedValue({ state });

        await expect(getRecordingAccess(["microphone"])).resolves.toBe(access);
    });

    it("needs every device, and doesn't open any to find out", async () => {
        query.mockImplementation(async ({ name }) => ({ state: name === "camera" ? "prompt" : "granted" }));
        await expect(getRecordingAccess(["microphone"])).resolves.toBe("granted");
        await expect(getRecordingAccess(["camera", "microphone"])).resolves.toBe("ask");

        query.mockImplementation(async ({ name }) => ({ state: name === "camera" ? "prompt" : "denied" }));
        await expect(getRecordingAccess(["camera", "microphone"])).resolves.toBe("denied");
        expect(getUserMedia).not.toHaveBeenCalled();
    });

    it("takes devices with names as allowed where neither can tell", async () => {
        query.mockRejectedValue(new TypeError("'camera' is not a valid permission name"));
        await expect(getRecordingAccess(["camera"])).resolves.toBe("ask");

        mockDeviceNames("FaceTime HD Camera");
        await expect(getRecordingAccess(["camera"])).resolves.toBe("granted");
    });

    it("asks by opening the devices, and closes them again", async () => {
        const tracks = [{ stop: vi.fn() }, { stop: vi.fn() }];
        getUserMedia.mockResolvedValue({ getTracks: () => tracks } as unknown as MediaStream);

        await askForRecordingAccess(["camera", "microphone"]);

        expect(getUserMedia).toHaveBeenCalledExactlyOnceWith({ audio: true, video: true });
        for (const { stop } of tracks) expect(stop).toHaveBeenCalledOnce();

        await askForRecordingAccess(["microphone"]);
        expect(getUserMedia).toHaveBeenLastCalledWith({ audio: true, video: false });
    });

    it.each([
        ["NotAllowedError", "permission-denied"],
        ["NotFoundError", "no-device"],
        ["AbortError", "failed"],
    ])("says why a device can't be used: %s", async (name, reason) => {
        getUserMedia.mockRejectedValue(new DOMException("No", name));

        const asking = askForRecordingAccess(["camera"]);
        await expect(asking).rejects.toThrow(VideoNoteRecorderError);
        await expect(asking).rejects.toMatchObject({ reason });
    });
});
