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
import { formatList } from "../../utils/FormattingUtils";
import type { ImagePack } from "./ImagePackStore";
import {
    deleteLeftoverImportedPacks,
    findImportedPacks,
    leftoverImportedPacks,
    planStickerPackImport,
    type StickerPackDraft,
} from "./importStickerPack";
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
        case StickerZipError.Empty:
            return _t("telement|stickers|import_unreadable");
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
 * @param deleted - The names of the packs Update deletes, as the set no longer needs them.
 */
async function askToImportAgain(name: string, count: number, deleted: string[]): Promise<ImportAgain | undefined> {
    const title = _t("telement|stickers|import_again_title", { name });
    const description = _t("telement|stickers|import_again_description", { count });
    const deletion =
        deleted.length > 0
            ? _t("telement|stickers|import_again_deletes", { count: deleted.length, names: formatList(deleted) })
            : undefined;
    let asNew = false;
    const modal = Modal.createDialog(QuestionDialog, {
        title,
        // Named by its own title, not by that of the Settings dialog it opens over
        ariaLabel: title,
        description: deletion ? `${description} ${deletion}` : description,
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

/**
 * Imports a Telegram sticker set from the zip the telegram-stickers-zip bot sent, from Settings › Stickers. A zip that
 * can't be imported is refused in a toast saying why; one that can goes on as {@link importStickerSet} says.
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
    await importStickerSet(client, parsed);
}

/**
 * Imports a Telegram sticker set, read from the bot's zip or from the user's own account. For a set imported before, it
 * asks whether to update the import written last or import the set as a new one, naming the import's packs that Update
 * deletes as the set now fills fewer. Then the pack editor opens on the set at once, titled Import a pack, its stickers
 * uploading in their tiles, for the user to review before Done saves it. A set split into several packs is reviewed one
 * pack at a time, "Title (1)" first, each opening once the one before is saved; closing one without saving stops there,
 * deleting nothing.
 *
 * @returns whether every pack of the set was saved
 */
export async function importStickerSet(client: MatrixClient, parsed: ParsedStickerZip): Promise<boolean> {
    let plan: StickerPackDraft[] | undefined;
    let leftovers: ImagePack[] = [];
    // Of a set imported more than once, an update writes over the import written last
    const [latest] = findImportedPacks(client, parsed.name);
    if (latest) {
        const update = planStickerPackImport(client, parsed, latest);
        const unneeded = leftoverImportedPacks(latest, update);
        const name = latest.packs.length === 1 ? (latest.packs[0].name ?? parsed.title) : parsed.title;
        const choice = await askToImportAgain(
            name,
            parsed.stickers.length,
            unneeded.map((pack) => pack.name ?? parsed.title),
        );
        if (!choice) return false;
        if (choice === "update") {
            plan = update;
            leftovers = unneeded;
        }
    }

    for (const draft of plan ?? planStickerPackImport(client, parsed)) {
        if (!(await openImportEditor(client, draft))) return false;
    }
    if (latest && leftovers.length > 0 && !(await deleteLeftoverImportedPacks(client, latest, leftovers))) {
        showStickerToast(_t("telement|stickers|pack_remove_failed"));
    }
    return true;
}
