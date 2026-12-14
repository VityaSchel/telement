/*
Copyright 2025 New Vector Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import classNames from "classnames";

type Props = {
    Icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
    toggled: boolean;
};

/**
 * Use this component for room header icons that toggle different right panel phases.
 * Will add a class to the icon when its button's panel is open.
 */
export function ToggleableIcon({ Icon, toggled }: Props): React.ReactElement {
    const highlightClass = classNames({
        mx_RoomHeader_toggled: toggled,
    });

    return <Icon className={highlightClass} />;
}
