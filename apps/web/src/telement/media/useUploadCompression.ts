/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { useCallback, useEffect, useRef, useState } from "react";

import { useSettingValue } from "../../hooks/useSettings";
import { SettingLevel } from "../../settings/SettingLevel";
import SettingsStore from "../../settings/SettingsStore";
import { canCompress, compressedCopy } from "./compressForSending";

/**
 * The upload dialog's "Compress images" for one file.
 */
export interface UploadCompression {
    /** Whether the dialog offers it: on Desktop, for a still picture or a GIF. */
    available: boolean;
    /** Whether it is ticked, which each device remembers in "Media.compress". */
    compress: boolean;
    /** Ticks or unticks it, for this upload and the next ones on this device. */
    setCompress: (compress: boolean) => void;
    /** The size of the copy that Upload sends, once it is ready, while ticked and when it is smaller. */
    compressedSize?: number;
    /**
     * The file that Upload sends: the smaller copy while ticked, waiting for it if needed, else the original. Undefined
     * when the dialog doesn't offer compression, which leaves the file to the upload's own rule.
     */
    fileToSend: () => Promise<File> | undefined;
}

/**
 * Compresses a picture or a GIF as soon as the upload dialog shows it with "Compress images" ticked, so that the dialog
 * can show the copy's size and Upload sends that copy without compressing it again.
 *
 * @param file - the file the dialog shows
 */
export function useUploadCompression(file: File): UploadCompression {
    const compress = useSettingValue("Media.compress");
    const [available, setAvailable] = useState(false);
    const [copy, setCopy] = useState<File | null>();
    const pending = useRef<Promise<File | null>>(undefined);

    useEffect(() => {
        let live = true;
        void canCompress(file).then((can) => live && setAvailable(can));
        return () => {
            live = false;
        };
    }, [file]);

    // The helper runs once per dialog: unticking keeps its copy for ticking again
    const compressOnce = useCallback((): Promise<File | null> => {
        pending.current ??= compressedCopy(file).then((compressed) => {
            setCopy(compressed);
            return compressed;
        });
        return pending.current;
    }, [file]);

    useEffect(() => {
        if (available && compress) void compressOnce();
    }, [available, compress, compressOnce]);

    const setCompress = useCallback((value: boolean): void => {
        void SettingsStore.setValue("Media.compress", null, SettingLevel.DEVICE, value);
    }, []);

    const fileToSend = useCallback((): Promise<File> | undefined => {
        if (!available) return undefined;
        if (!compress) return Promise.resolve(file);
        return compressOnce().then((compressed) => compressed ?? file);
    }, [available, compress, compressOnce, file]);

    return {
        available,
        compress,
        setCompress,
        compressedSize: available && compress && copy ? copy.size : undefined,
        fileToSend,
    };
}
