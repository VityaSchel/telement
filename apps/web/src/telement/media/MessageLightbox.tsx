/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React, { type JSX, type ReactNode } from "react";
import FocusLock from "react-focus-lock";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import MessageContextMenu from "../../components/views/context_menus/MessageContextMenu";
import { aboveLeftOf } from "../../components/structures/ContextMenu";
import { type RoomPermalinkCreator } from "../../utils/permalinks/Permalinks";

/** Props for {@link MessageLightbox}. */
interface MessageLightboxProps {
    /** The message the viewer shows, whose options menu the viewer's "…" button opens. */
    mxEvent?: MatrixEvent;
    /** Where the "…" button is while the options menu is open, which the menu opens next to. */
    optionsAnchor?: DOMRect;
    /** Creates the links to the message that the options menu shares. */
    permalinkCreator?: RoomPermalinkCreator;
    /** Called when the options menu closes. */
    closeOptions: () => void;
    /** Closes the viewer, as the options menu does once it removed the message. */
    onFinished: () => void;
    /** The viewer. */
    children: ReactNode;
}

/**
 * A message's media viewer in a lightbox dialog, with the message's options menu while it is open. Focus stays inside
 * it while it is open and returns to what had it before.
 */
export function MessageLightbox({
    mxEvent,
    optionsAnchor,
    permalinkCreator,
    closeOptions,
    onFinished,
    children,
}: MessageLightboxProps): JSX.Element {
    return (
        // The lock's own element must not change the layout: the view fills the lightbox itself.
        <FocusLock returnFocus={true} lockProps={{ style: { display: "contents" } }}>
            {children}
            {optionsAnchor && mxEvent && (
                <MessageContextMenu
                    {...aboveLeftOf(optionsAnchor)}
                    mxEvent={mxEvent}
                    permalinkCreator={permalinkCreator}
                    onFinished={closeOptions}
                    onCloseDialog={onFinished}
                />
            )}
        </FocusLock>
    );
}
