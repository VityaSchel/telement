/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type ActionPayload } from "../payloads";
import { type Action } from "../actions";

/** Telement: focuses the chat list's search field, as ⇧⌘F does. */
export interface FocusChatListSearchPayload extends ActionPayload {
    action: Action.FocusChatListSearch;
    /** What the field starts with, such as a character typed while the chat list had the focus. */
    initialText?: string;
}
