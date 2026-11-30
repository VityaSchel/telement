/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { PackLocation } from "./ImagePackWriter";

/**
 * Opens the pack editor, on a new pack or on one of the user's own.
 */
export type PackEditorOpener = (pack?: PackLocation) => void;

/**
 * The pack editor, through which every "Create a pack" and "Edit pack" goes. It arrives with the editor; while it is
 * undefined, nothing offers to create or edit a pack.
 */
export const openPackEditor: PackEditorOpener | undefined = undefined;
