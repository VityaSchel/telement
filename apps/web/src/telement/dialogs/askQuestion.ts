/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import Modal, { type ComponentProps } from "../../Modal";
import QuestionDialog from "../../components/views/dialogs/QuestionDialog";

/**
 * Asks a question in Element's question dialog.
 *
 * The dialog is named by its own title unless `ariaLabel` says otherwise: BaseDialog gives every dialog's title the
 * same ID, `mx_BaseDialog_title`, so a dialog opened over another, such as over Settings, would be named by the title
 * of the one under it.
 *
 * @returns whether the user confirmed.
 */
export async function askQuestion(props: ComponentProps<typeof QuestionDialog>): Promise<boolean> {
    const { finished } = Modal.createDialog(QuestionDialog, { ariaLabel: props.title, ...props });
    const [confirmed] = await finished;
    return !!confirmed;
}
