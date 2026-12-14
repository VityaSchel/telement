/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/**
 * Why a GIPHY request failed, which decides what the GIFs tab says:
 * - `rateLimited`: the key's quota is used up for now, which GIPHY says with a 429. Requests wait for a cooldown.
 * - `offline`: the device is offline.
 * - `unavailable`: GIPHY failed or didn't answer, or answered with its stand-in response for an outage.
 * - `badKey`: GIPHY rejected the key. No request is made again until the app reloads.
 */
export type GiphyErrorReason = "rateLimited" | "offline" | "unavailable" | "badKey";

/** A GIPHY request that failed. An aborted request rejects with its abort reason instead. */
export class GiphyError extends Error {
    public constructor(
        public readonly reason: GiphyErrorReason,
        /** GIPHY's HTTP status, when it answered. */
        public readonly status?: number,
        options?: ErrorOptions,
    ) {
        super(
            status === undefined ? `GIPHY request failed: ${reason}` : `GIPHY request failed: ${reason} (${status})`,
            options,
        );
        this.name = "GiphyError";
    }
}
