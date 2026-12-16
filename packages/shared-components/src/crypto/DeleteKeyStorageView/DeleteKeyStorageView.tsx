/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

import React, { type JSX } from "react";
import { InlineSpinner, Text } from "@vector-im/compound-web";

import styles from "./DeleteKeyStorageView.module.css";
import { type ViewModel, useViewModel } from "../../core/viewmodel";
import { Flex } from "../../core/utils/Flex";
import { useI18n } from "../../core/i18n/i18nContext";
import { DialogFooterButton, DialogFooterView } from "../../telement/core/DialogFooterView";

/** Snapshot data for the delete key storage confirmation. */
export interface DeleteKeyStorageViewSnapshot {
    /** True while key storage is being deleted. */
    busy: boolean;
    /** True if the last attempt to delete key storage failed. */
    failed: boolean;
}

/** User actions emitted by the delete key storage confirmation. */
export interface DeleteKeyStorageViewActions {
    /** Invoked when the user confirms deleting key storage. */
    confirm: () => void;
    /** Invoked when the user backs out without deleting key storage. */
    cancel: () => void;
}

/** View model contract for the delete key storage confirmation. */
export type DeleteKeyStorageViewModel = ViewModel<DeleteKeyStorageViewSnapshot, DeleteKeyStorageViewActions>;

interface DeleteKeyStorageViewProps {
    /**
     * The view model for the delete key storage confirmation.
     */
    vm: DeleteKeyStorageViewModel;
}

/**
 * Asks the user to confirm deleting key storage, and shows progress until the deletion has finished.
 *
 * Both buttons are disabled while the deletion runs, so it cannot be cancelled or started twice,
 * and the delete button shows a spinner before its label.
 *
 * @example
 * ```tsx
 * <DeleteKeyStorageView vm={deleteKeyStorageViewModel} />
 * ```
 */
export function DeleteKeyStorageView({ vm }: Readonly<DeleteKeyStorageViewProps>): JSX.Element {
    const { translate: _t } = useI18n();
    const { busy, failed } = useViewModel(vm);

    return (
        // Telement: stretched, so that the footer reaches the end edge and keeps its buttons there
        <Flex direction="column" align="stretch" gap="var(--cpd-space-6x)">
            <Text>{_t("encryption|delete_key_storage|description")}</Text>
            {failed && (
                <Text className={styles.error} role="alert">
                    {_t("encryption|delete_key_storage|error")}
                </Text>
            )}
            {/* Telement: the shared dialog footer, Cancel before the red action */}
            <DialogFooterView>
                <DialogFooterButton disabled={busy} onClick={vm.cancel}>
                    {_t("action|cancel")}
                </DialogFooterButton>
                <DialogFooterButton destructive disabled={busy} onClick={vm.confirm}>
                    {busy && <InlineSpinner />}
                    {_t("action|delete")}
                </DialogFooterButton>
            </DialogFooterView>
        </Flex>
    );
}
