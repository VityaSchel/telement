/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type ComponentType, type JSX, type SVGAttributes } from "react";
import { CloseIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { _t } from "../../../core/i18n/i18n";
import styles from "./PickerNotice.module.css";

interface PickerNoticeProps {
    /** A 16px glyph before the text. */
    Icon: ComponentType<SVGAttributes<SVGElement>>;
    text: string;
    onDismiss: () => void;
}

/**
 * A line a picker in the composer's drawer shows once per account above its search, such as that stickers aren't
 * end-to-end encrypted, with a button that dismisses it.
 */
export function PickerNotice({ Icon, text, onDismiss }: Readonly<PickerNoticeProps>): JSX.Element {
    return (
        <div className={styles.notice} role="note">
            <Icon aria-hidden className={styles.icon} />
            <span className={styles.text}>{text}</span>
            <button type="button" className={styles.dismiss} aria-label={_t("action|dismiss")} onClick={onDismiss}>
                <CloseIcon aria-hidden />
            </button>
        </div>
    );
}
