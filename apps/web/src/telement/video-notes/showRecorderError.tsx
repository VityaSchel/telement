/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";

import { _t } from "../../languageHandler";
import Modal from "../../Modal";
import PlatformPeg from "../../PlatformPeg";
import SdkConfig from "../../SdkConfig";
import QuestionDialog from "../../components/views/dialogs/QuestionDialog";
import ErrorDialog from "../../components/views/dialogs/ErrorDialog";
import { type MediaAccessKind } from "../../BasePlatform";
import { type VideoNoteRecorderErrorReason } from "./VideoNoteRecorder";

/** Where to allow the camera and microphone, from where Telement runs. */
function deniedDescription(brand: string): string {
    if (PlatformPeg.get()?.getHumanReadableName() !== "Electron Platform") {
        return _t("telement|video_note|access_denied_browser", { brand });
    }
    if (/Mac/.test(navigator.userAgent)) return _t("telement|video_note|access_denied_macos", { brand });
    if (/Windows/.test(navigator.userAgent)) return _t("telement|video_note|access_denied_windows", { brand });
    return _t("telement|video_note|access_denied_desktop", { brand });
}

/** Which of the camera and microphone the system denies, camera first, or null if it can't tell. */
async function deniedKind(): Promise<{ kind: MediaAccessKind; restricted: boolean } | null> {
    const platform = PlatformPeg.get();
    if (!platform) return null;
    for (const kind of ["camera", "microphone"] as const) {
        const status = await platform.getMediaAccessStatus(kind);
        if (status === "denied" || status === "restricted") return { kind, restricted: status === "restricted" };
    }
    return null;
}

async function showAccessDenied(): Promise<void> {
    const brand = SdkConfig.get().brand;
    const platform = PlatformPeg.get();
    const denied = await deniedKind();
    if (denied?.restricted) {
        Modal.createDialog(ErrorDialog, {
            title: _t("telement|video_note|access_title"),
            description: <p>{_t("telement|video_note|access_restricted", { brand })}</p>,
        });
        return;
    }

    // Only System Settings can allow them again once macOS has asked and been told no
    if (platform?.canOpenMediaPrivacySettings()) {
        const { finished } = Modal.createDialog(QuestionDialog, {
            title: _t("telement|video_note|access_title"),
            description: <p>{deniedDescription(brand)}</p>,
            button: _t("telement|video_note|open_system_settings"),
        });
        const [open] = await finished;
        if (open) await platform.openMediaPrivacySettings(denied?.kind ?? "camera");
        return;
    }

    Modal.createDialog(ErrorDialog, {
        title: _t("telement|video_note|access_title"),
        description: <p>{deniedDescription(brand)}</p>,
    });
}

/**
 * Explains why a video message couldn't be recorded and how to fix it.
 */
export async function showRecorderError(reason: VideoNoteRecorderErrorReason): Promise<void> {
    const brand = SdkConfig.get().brand;
    switch (reason) {
        case "permission-denied":
            return showAccessDenied();
        case "no-device":
            Modal.createDialog(ErrorDialog, {
                title: _t("telement|video_note|no_device_title"),
                description: <p>{_t("telement|video_note|no_device_description", { brand })}</p>,
            });
            return;
        case "unsupported":
            Modal.createDialog(ErrorDialog, {
                title: _t("telement|video_note|unsupported_title"),
                description: <p>{_t("telement|video_note|unsupported_description", { brand })}</p>,
            });
            return;
        case "failed":
            Modal.createDialog(ErrorDialog, {
                title: _t("telement|video_note|failed_title"),
                description: <p>{_t("telement|video_note|failed_description")}</p>,
            });
    }
}
