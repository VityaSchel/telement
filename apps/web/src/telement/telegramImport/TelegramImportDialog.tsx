/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";
import { TelegramImportView, useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import BaseDialog from "../../components/views/dialogs/BaseDialog";
import Modal from "../../Modal";
import { _t } from "../../languageHandler";
import { TelegramImportViewModel } from "../../viewmodels/telement/telegramImport/TelegramImportViewModel";
import { TelegramImport } from "./TelegramImport";

interface TelegramImportDialogProps {
    client: MatrixClient;
    /** The import, kept for as long as the dialog is open (see {@link openTelegramImportDialog}). */
    telegram: TelegramImport;
    onFinished: () => void;
}

/**
 * The Import from Telegram dialog, a 560px dialog that signs in to the user's own Telegram account and imports their
 * saved GIFs and sticker sets. Closing it, by Cancel, Done, its × or Escape, ends the session, which signs out.
 */
export function TelegramImportDialog({
    client,
    telegram,
    onFinished,
}: Readonly<TelegramImportDialogProps>): JSX.Element {
    const vm = useCreateAutoDisposedViewModel(
        () => new TelegramImportViewModel({ client, telegram, onClose: onFinished }),
    );
    const title = _t("telement|telegram_import|title");
    return (
        <BaseDialog
            className="mx_TelementTelegramImport"
            title={title}
            // Named by its own title, not by that of the Settings dialog it opens over
            aria-label={title}
            onFinished={onFinished}
        >
            <TelegramImportView vm={vm} />
        </BaseDialog>
    );
}

/** Opens the Import from Telegram dialog, from Settings › Stickers. */
/**
 * Opens the Import from Telegram dialog on a new import, which ends, signing out of Telegram, when the dialog closes.
 * The import is kept here rather than by the dialog's view, as another dialog opened over this one unmounts the view
 * until it closes.
 */
export function openTelegramImportDialog(client: MatrixClient): void {
    const telegram = new TelegramImport(client);
    const { finished } = Modal.createDialog(TelegramImportDialog, { client, telegram });
    void finished.finally(() => telegram.end());
}
