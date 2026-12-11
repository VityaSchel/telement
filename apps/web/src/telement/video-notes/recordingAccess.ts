/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MediaAccessKind } from "../../BasePlatform";
import MediaDeviceHandler, { MediaDeviceKindEnum } from "../../MediaDeviceHandler";
import PlatformPeg from "../../PlatformPeg";
import { errorReason, VideoNoteRecorderError } from "./VideoNoteRecorder";

/** Whether devices can be used: at once, only after the system or the browser asks the user, or not at all. */
export type RecordingAccess = "granted" | "ask" | "denied";

const DEVICE_KINDS: Record<MediaAccessKind, MediaDeviceKindEnum> = {
    camera: MediaDeviceKindEnum.VideoInput,
    microphone: MediaDeviceKindEnum.AudioInput,
};

/** Browsers name the devices only to a page that may use them. */
async function hasNamedDevice(kind: MediaAccessKind): Promise<boolean> {
    const devices = await MediaDeviceHandler.getDevices().catch(() => undefined);
    return !!devices?.[DEVICE_KINDS[kind]]?.some(({ label }) => label);
}

async function getAccessTo(kind: MediaAccessKind): Promise<RecordingAccess> {
    switch (await PlatformPeg.get()?.getMediaAccessStatus(kind)) {
        case "granted":
            return "granted";
        case "not-determined":
            return "ask";
        case "denied":
        case "restricted":
            return "denied";
    }

    try {
        const { state } = await navigator.permissions.query({ name: kind });
        if (state !== "prompt") return state;
    } catch {
        // Not every browser can tell, or knows these names
    }
    return (await hasNamedDevice(kind)) ? "granted" : "ask";
}

/** Whether all of the given devices can be used, which neither opens them nor asks the user. */
export async function getRecordingAccess(kinds: MediaAccessKind[]): Promise<RecordingAccess> {
    const access = await Promise.all(kinds.map(getAccessTo));
    if (access.includes("denied")) return "denied";
    return access.includes("ask") ? "ask" : "granted";
}

/**
 * Has the system or the browser ask the user whether the given devices can be used, and waits for the answer. Nothing
 * is recorded: the devices are opened, as only that asks, and closed again.
 * @throws {VideoNoteRecorderError} if the user says no, or there is no such device.
 */
export async function askForRecordingAccess(kinds: MediaAccessKind[]): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) throw new VideoNoteRecorderError("unsupported");
    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            audio: kinds.includes("microphone"),
            video: kinds.includes("camera"),
        });
        for (const track of stream.getTracks()) track.stop();
    } catch (error) {
        throw new VideoNoteRecorderError(errorReason(error), { cause: error });
    }
}
