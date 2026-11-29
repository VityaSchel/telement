/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX } from "react";
import classNames from "classnames";
import { Tooltip } from "@vector-im/compound-web";
import { CopyIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { CopyTextButton } from "../../components/views/elements/CopyableText";

/** Props for {@link SettingsInfoRow}. */
interface SettingsInfoRowProps {
    /** What the row shows, at its start. */
    label: string;
    /** The value, at the row's end in secondary text. */
    value: string;
    /**
     * Whether the value is an identifier to copy, such as a room's ID: it is drawn as typed, cut short where the row
     * ends with the whole of it in a tooltip, and followed by a copy button.
     */
    copyable?: boolean;
}

/**
 * A row of a settings card showing something that can't be changed there, as Telegram lists a chat's details: the
 * label on the card's content edge and the value in secondary text at the row's end, as a value row without its menu.
 *
 * @example
 * ```tsx
 * <SettingsInfoRow label="Internal room ID" value={room.roomId} copyable />
 * <SettingsInfoRow label="Room version" value={room.getVersion()} />
 * ```
 */
export function SettingsInfoRow({ label, value, copyable = false }: Readonly<SettingsInfoRowProps>): JSX.Element {
    const valueElement = <span className="mx_SettingsInfoRow_value">{value}</span>;

    return (
        <div className={classNames("mx_SettingsInfoRow", { mx_SettingsInfoRow_copyable: copyable })}>
            <span className="mx_SettingsInfoRow_label">{label}</span>
            <span className="mx_SettingsInfoRow_end">
                {copyable ? (
                    <>
                        <Tooltip description={value}>{valueElement}</Tooltip>
                        <CopyTextButton getTextToCopy={() => value} className="mx_SettingsInfoRow_copyButton">
                            <CopyIcon />
                        </CopyTextButton>
                    </>
                ) : (
                    valueElement
                )}
            </span>
        </div>
    );
}
