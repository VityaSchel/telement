/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";
import { logger } from "matrix-js-sdk/src/logger";
import { DialogFooterButton } from "@element-hq/web-shared-components";

import { _t } from "../../languageHandler";
import Modal from "../../Modal";
import QuestionDialog from "../../components/views/dialogs/QuestionDialog";
import type { ImagePack } from "./ImagePackStore";
import type { PackLocation } from "./ImagePackWriter";
import { findImportedPacks, planStickerPackImport } from "./importStickerPack";
import { openImportEditor } from "./openPackEditor";
import { type ParsedStickerZip, parseStickerZip, StickerZipError, StickerZipProblem } from "./parseStickerZip";
import { showStickerToast } from "./stickerToast";

/**
 * The username of the telegram-stickers-zip bot, which sends a Telegram sticker set as the zip Telement imports. A
 * placeholder until the bot's username is chosen.
 */
export const STICKER_ZIP_BOT = "stickerszipbot";

/** What the user is told about a zip that can't be imported, in one line. */
function problemText(error: unknown): string {
    if (!(error instanceof StickerZipProblem)) return _t("telement|stickers|import_failed");
    const bot = STICKER_ZIP_BOT;
    switch (error.reason) {
        case StickerZipError.NotZip:
            return _t("telement|stickers|import_not_zip");
        case StickerZipError.NoManifest:
        case StickerZipError.UnknownFormat:
            return _t("telement|stickers|import_not_sticker_set", { bot });
        case StickerZipError.BadManifest:
        case StickerZipError.BadEntry:
            return _t("telement|stickers|import_damaged");
        case StickerZipError.UnsupportedVersion:
            return _t("telement|stickers|import_newer_version");
        case StickerZipError.TooLarge:
            return _t("telement|stickers|import_too_large");
        case StickerZipError.Empty: {
            const { animated = 0, video = 0 } = error.skipped ?? {};
            if (animated > 0 && video > 0) return _t("telement|stickers|import_only_animated_video");
            if (animated > 0) return _t("telement|stickers|import_only_animated");
            if (video > 0) return _t("telement|stickers|import_only_video");
            return _t("telement|stickers|import_unreadable");
        }
    }
}

/** What to do with a set imported before. */
type ImportAgain = "update" | "new";

/**
 * Asks what to do with a set imported before: Update writes the zip's stickers over its pack, Import as new adds
 * another pack, and Cancel or the × imports nothing.
 *
 * @param name - The pack's name, or the set's when it was split into several.
 * @param count - How many stickers the zip brings.
 */
async function askToImportAgain(name: string, count: number): Promise<ImportAgain | undefined> {
    const title = _t("telement|stickers|import_again_title", { name });
    let asNew = false;
    const modal = Modal.createDialog(QuestionDialog, {
        title,
        // Named by its own title, not by that of the Settings dialog it opens over
        ariaLabel: title,
        description: _t("telement|stickers|import_again_description", { count }),
        button: _t("telement|stickers|import_again_update"),
        extraButtons: (
            <DialogFooterButton
                onClick={() => {
                    asNew = true;
                    modal.close();
                }}
            >
                {_t("telement|stickers|import_again_as_new")}
            </DialogFooterButton>
        ),
    });
    const [update] = await modal.finished;
    if (asNew) return "new";
    return update ? "update" : undefined;
}

/** Where a pack is, for one that has a place. */
function locationOf(pack: ImagePack): PackLocation[] {
    return pack.roomId !== undefined && pack.stateKey !== undefined
        ? [{ roomId: pack.roomId, stateKey: pack.stateKey }]
        : [];
}

/**
 * Imports a Telegram sticker set from the zip the telegram-stickers-zip bot sent, from Settings › Stickers. A zip that
 * can't be imported is refused in a toast saying why. For a set imported before, it asks whether to update its pack
 * or import it as a new one. Then the pack editor opens on the set at once, titled Import a pack, its stickers
 * uploading in their tiles, for the user to review before Done saves it. A set split into several packs is reviewed one
 * pack at a time, "Title (1)" first, each opening once the one before is saved; closing one without saving stops there.
 */
export async function importStickerZip(client: MatrixClient, file: File): Promise<void> {
    let parsed: ParsedStickerZip;
    try {
        parsed = await parseStickerZip(file);
    } catch (e) {
        logger.warn("Can't import a sticker zip", e);
        showStickerToast(problemText(e));
        return;
    }

    let replacing: PackLocation[] = [];
    // In the order of their names, so that an update writes "Title (1)" over "Title (1)"
    const imported = findImportedPacks(client, parsed.name).sort((a, b) =>
        (a.name ?? "").localeCompare(b.name ?? "", undefined, { numeric: true }),
    );
    if (imported.length > 0) {
        const name = imported.length === 1 ? (imported[0].name ?? parsed.title) : parsed.title;
        const choice = await askToImportAgain(name, parsed.stickers.length);
        if (!choice) return;
        if (choice === "update") replacing = imported.flatMap(locationOf);
    }

    for (const draft of planStickerPackImport(client, parsed, replacing)) {
        if (!(await openImportEditor(client, draft))) return;
    }
}
