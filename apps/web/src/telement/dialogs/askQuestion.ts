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
 * @returns whether the user confirmed.
 */
export async function askQuestion(props: ComponentProps<typeof QuestionDialog>): Promise<boolean> {
    const { finished } = Modal.createDialog(QuestionDialog, props);
    const [confirmed] = await finished;
    return !!confirmed;
}
