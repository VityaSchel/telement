/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import { StickerPackEditorView } from "@element-hq/web-shared-components";

import BaseDialog from "../../components/views/dialogs/BaseDialog";
import type { StickerPackEditorViewModel } from "../../viewmodels/telement/stickers/StickerPackEditorViewModel";

interface StickerPackEditorDialogProps {
    vm: StickerPackEditorViewModel;
    /** Edit pack for a pack that exists, Import a pack for an imported one to review, and Create a pack otherwise. */
    title: string;
    /** Closes the dialog, saying whether Done saved the pack. */
    onFinished: (saved?: boolean) => void;
}

/**
 * The sticker pack editor as a 640px dialog. Its × and Escape ask before throwing changes away.
 */
export function StickerPackEditorDialog({ vm, title }: Readonly<StickerPackEditorDialogProps>): JSX.Element {
    return (
        <BaseDialog
            className="mx_StickerPackEditor"
            title={title}
            // Named by its own title, not by that of the Settings dialog it often opens over
            aria-label={title}
            onFinished={vm.close}
        >
            <StickerPackEditorView vm={vm} />
        </BaseDialog>
    );
}
