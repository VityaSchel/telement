/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import type { GiphyGif, GiphyRenditionName } from "./parseGiphyResponse";

/**
 * The renditions to send, best first: the original, at most 480px on its longer side, then GIPHY's copies downsized to
 * under 5 MB and 2 MB, for an original that is larger than that or than the server accepts.
 */
const SEND_RENDITIONS: GiphyRenditionName[] = ["original", "downsized_medium", "downsized"];

/** The largest GIF sent: everyone in the chat downloads it, as GIFs play by themselves. */
const MAX_GIF_BYTES = 5 * 1024 * 1024;

/** What a sent GIF's event says as its text, which the chat list shows. */
export const GIF_BODY = "GIF";

/** Why a GIF couldn't be downloaded to be sent. */
export type GifDownloadErrorReason = "tooLarge" | "failed";

/** A GIF that couldn't be downloaded to be sent. An aborted download rejects with its abort reason instead. */
export class GifDownloadError extends Error {
    public constructor(
        public readonly reason: GifDownloadErrorReason,
        options?: ErrorOptions,
    ) {
        super(
            reason === "tooLarge"
                ? "No rendition of the GIF is small enough to send"
                : "The GIF couldn't be downloaded",
            options,
        );
        this.name = "GifDownloadError";
    }
}

/** What limits a GIF's download. */
export interface DownloadGifOptions {
    /** The largest upload the homeserver accepts, in bytes, if it says. */
    uploadLimit?: number | null;
    signal?: AbortSignal;
}

/** The error a failed download rejects with: an aborted one with its abort reason, as fetch does. */
function downloadError(cause: unknown, signal?: AbortSignal): unknown {
    return signal?.aborted ? cause : new GifDownloadError("failed", { cause });
}

/** Downloads a rendition, or returns null when it turns out larger than GIPHY said and than `maxBytes`. */
async function downloadRendition(url: string, maxBytes: number, signal?: AbortSignal): Promise<Blob | null> {
    let response: Response;
    try {
        response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal });
    } catch (e) {
        throw downloadError(e, signal);
    }

    // GIPHY sends a web page instead of the file to a request that asks for HTML first
    const type = response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
    const length = Number(response.headers.get("Content-Length") ?? 0);
    if (!response.ok || type !== "image/gif") {
        void response.body?.cancel();
        throw downloadError(new Error(`Got ${response.status} ${type}`), signal);
    }
    if (length > maxBytes) {
        void response.body?.cancel();
        return null;
    }

    let blob: Blob;
    try {
        blob = await response.blob();
    } catch (e) {
        throw downloadError(e, signal);
    }
    if (blob.size === 0) throw downloadError(new Error("Got an empty file"), signal);
    return blob.size <= maxBytes ? blob : null;
}

/**
 * Downloads a GIF to send it as a file. It takes the largest rendition that is at most 5 MB and that the server
 * accepts, going by the size GIPHY gives and then by the file's own, as GIPHY's may be off. The file's name is what its
 * event says (GIF_BODY).
 */
export async function downloadGifFile(gif: GiphyGif, { uploadLimit, signal }: DownloadGifOptions = {}): Promise<File> {
    const maxBytes = Math.min(MAX_GIF_BYTES, uploadLimit ?? Infinity);
    const renditions = SEND_RENDITIONS.map((name) => gif.images[name]).filter((image) => image !== undefined);
    if (renditions.length === 0) throw new GifDownloadError("failed", { cause: new Error("No rendition to send") });

    // A downsized rendition is the original itself when that is small enough already
    const urls = new Set(
        renditions.filter((image) => image.size === undefined || image.size <= maxBytes).map(({ url }) => url),
    );
    for (const url of urls) {
        const blob = await downloadRendition(url, maxBytes, signal);
        if (blob) return new File([blob], GIF_BODY, { type: "image/gif" });
    }
    throw new GifDownloadError("tooLarge");
}
