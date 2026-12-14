/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type TimelineRenderingType } from "../../contexts/RoomContext";
import { type ActionPayload } from "../../dispatcher/payloads";

/** Asks the composer of a timeline to switch its record button between voice and video, as its shortcut does. */
export const SWITCH_RECORD_MODE = "telement_switch_record_mode";

/** The payload of {@link SWITCH_RECORD_MODE}. */
export interface SwitchRecordModePayload extends ActionPayload {
    action: typeof SWITCH_RECORD_MODE;
    /** The timeline whose composer switches. */
    context: TimelineRenderingType;
}
