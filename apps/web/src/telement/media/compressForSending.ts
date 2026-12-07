/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { logger } from "matrix-js-sdk/src/logger";

import type { CompressibleMediaKind } from "../../BasePlatform";
import PlatformPeg from "../../PlatformPeg";
import SettingsStore from "../../settings/SettingsStore";

/** The still pictures that the media helper reads. Animated PNGs and WebPs it leaves as they are. */
const STILL_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/bmp", "image/tiff"]);

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif" };

function kindOf({ type }: Blob): CompressibleMediaKind | null {
    if (type === "image/gif") return "gif";
    return STILL_TYPES.has(type) ? "image" : null;
}

/** The file's name with the extension of its new type, when it had an extension. */
function renamed(name: string, mimetype: string): string {
    const extension = EXTENSIONS[mimetype];
    const dot = name.lastIndexOf(".");
    if (!extension || dot <= 0) return name;
    return `${name.slice(0, dot)}.${extension}`;
}

/**
 * Compresses a picture or a GIF before it is sent, as Telegram does: the desktop app's media helper scales a still
 * picture down to at most 2560 pixels and re-encodes it, and re-encodes a GIF. The file goes as it is when that wouldn't
 * be smaller, in a browser, which has no helper, and when "Media.compress" is off.
 *
 * @param file - the file the user picked, pasted or dropped, or a GIF from GIPHY
 * @param signal - stops waiting for the helper when the upload is cancelled meanwhile
 * @returns the file to send
 */
export async function compressForSending(file: File, signal?: AbortSignal): Promise<File> {
    const kind = kindOf(file);
    if (!kind || !SettingsStore.getValue("Media.compress")) return file;

    let compressed;
    try {
        compressed = await PlatformPeg.get()?.compressMedia(kind, file);
    } catch (e) {
        logger.warn(`Failed to compress a ${kind}, sending it as it is`, e);
        return file;
    }
    signal?.throwIfAborted();
    if (!compressed || compressed.data.byteLength >= file.size) return file;
    return new File([compressed.data], renamed(file.name, compressed.mimetype), {
        type: compressed.mimetype,
        lastModified: file.lastModified,
    });
}
