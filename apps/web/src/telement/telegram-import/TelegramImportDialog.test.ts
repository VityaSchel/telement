/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it, vi } from "vitest";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";

import Modal from "../../Modal";
import { TelegramImport } from "./TelegramImport";
import { openTelegramImportDialog, TelegramImportDialog } from "./TelegramImportDialog";

vi.mock("./TelegramImport", () => ({
    TelegramImport: vi.fn(function (this: { end: () => Promise<void> }) {
        this.end = vi.fn(async () => {});
    }),
}));

describe("openTelegramImportDialog", () => {
    it("keeps one import for as long as the dialog is open and ends it, signing out, when the dialog closes", async () => {
        let close!: () => void;
        const finished = new Promise<[]>((resolve) => (close = () => resolve([])));
        const createDialog = vi.spyOn(Modal, "createDialog").mockReturnValue({ finished, close: vi.fn() });
        const client = {} as MatrixClient;

        openTelegramImportDialog(client);

        const telegram = vi.mocked(TelegramImport).mock.instances[0] as unknown as { end: () => Promise<void> };
        expect(createDialog).toHaveBeenCalledWith(TelegramImportDialog, { client, telegram });
        expect(telegram.end).not.toHaveBeenCalled();
        close();
        await vi.waitFor(() => expect(telegram.end).toHaveBeenCalledTimes(1));
    });
});
