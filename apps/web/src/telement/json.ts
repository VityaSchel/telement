/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** Whether a value read from JSON is an object, not an array or null. */
export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The strings of a list read from JSON, or none when it isn't a list. */
export function stringList(value: unknown): string[] {
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/** A value read from JSON as an `mxc://` URL, if it is one. */
export function mxcUrl(value: unknown): string | undefined {
    return typeof value === "string" && value.startsWith("mxc://") ? value : undefined;
}
