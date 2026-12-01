/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, useEffect } from "react";
import type { MatrixClient } from "matrix-js-sdk/src/matrix";
import { StickerPackEditorView, useCreateAutoDisposedViewModel } from "@element-hq/web-shared-components";

import BaseDialog from "../../components/views/dialogs/BaseDialog";
import { _t } from "../../languageHandler";
import { StickerPackEditorViewModel } from "../../viewmodels/telement/stickers/StickerPackEditorViewModel";
import type { StickerPackDraft } from "./importStickerPack";
import type { PackEditorTarget } from "./openPackEditor";

/**
 * Lets whoever opened the editor ask it whether it may close, such as on a click beside the dialog.
 */
export class StickerPackEditorCloseGuard {
    private confirm?: () => Promise<boolean>;

    /** Sets what decides whether the editor may close, or, without it, lets the editor close at once. */
    public attach(confirm?: () => Promise<boolean>): void {
        this.confirm = confirm;
    }

    /** Whether the editor may close, asking the user first if it has changes. */
    public confirmClose(): Promise<boolean> {
        return this.confirm?.() ?? Promise.resolve(true);
    }
}

interface StickerPackEditorDialogProps {
    client: MatrixClient;
    target?: PackEditorTarget;
    /** An imported pack to review, whose stickers upload as the editor opens. */
    draft?: StickerPackDraft;
    guard?: StickerPackEditorCloseGuard;
    /** Closes the dialog, saying whether Done saved the pack. */
    onFinished: (saved?: boolean) => void;
}

/**
 * The sticker pack editor as a 640px dialog, titled Edit pack for a pack that exists, Import a pack for an imported one
 * to review, and Create a pack otherwise. Its × and Escape ask before throwing changes away.
 */
export function StickerPackEditorDialog({
    client,
    target,
    draft,
    guard,
    onFinished,
}: Readonly<StickerPackEditorDialogProps>): JSX.Element {
    const vm = useCreateAutoDisposedViewModel(
        () => new StickerPackEditorViewModel({ client, target, draft, onFinished }),
    );
    useEffect(() => {
        guard?.attach(vm.confirmClose);
        return () => guard?.attach();
    }, [guard, vm]);

    let title = _t("telement|stickers|create_pack");
    if (target?.stateKey !== undefined) title = _t("telement|stickers|edit_pack");
    else if (draft) title = _t("telement|stickers|import_pack");
    return (
        <BaseDialog
            className="mx_TelementStickerPackEditor"
            title={title}
            // Named by its own title, not by that of the Settings dialog it often opens over
            aria-label={title}
            onFinished={vm.close}
        >
            <StickerPackEditorView vm={vm} />
        </BaseDialog>
    );
}
