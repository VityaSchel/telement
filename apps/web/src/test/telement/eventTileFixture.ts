/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// The package's built bundle needs Node's `process`, so the tile is written out below and its stylesheet is loaded
// from source, with its local class names
// eslint-disable-next-line no-restricted-imports
import eventTileViewStyles from "../../../../../packages/shared-components/src/room/timeline/event-tile/EventTileView/EventTileView.module.css?raw";
// The package doesn't export its token stylesheet on its own
// eslint-disable-next-line no-restricted-imports
import telementTokens from "../../../../../packages/shared-components/src/telement/tokens.css?raw";

import { unglobal } from "./browserCss";

/** Your own message in a bubble, as EventTilePreview renders it: the last of its run. */
export const OWN_BUBBLE_TILE = `
    <div class="root mx_EventTile stateOwnEvent stateLastInSection layoutBubble">
        <div class="line mx_EventTile_line">
            <div class="slotBody">
                <div class="mx_MTextBody mx_EventTile_content" data-event-layout="bubble">
                    <div class="mx_EventTile_body">Hey you. You're the best!</div>
                </div>
            </div>
        </div>
    </div>
`;

/** The shared components' layer for an event tile: Telement's tokens and the tile's stylesheet. */
export function eventTileLayer(): string {
    return `${telementTokens}\n${unglobal(eventTileViewStyles)}`;
}
