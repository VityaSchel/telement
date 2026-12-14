/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type MatrixClient, type MatrixEvent } from "matrix-js-sdk/src/matrix";
import {
    BaseViewModel,
    type FailedMessageMarkViewModel as FailedMessageMarkViewModelInterface,
    type FailedMessageMarkViewSnapshot,
} from "@element-hq/web-shared-components";

import { cancelPending, resendFailed } from "../../../telement/timeline/pendingEvents";

/** Props for {@link FailedMessageMarkViewModel}. */
export interface FailedMessageMarkViewModelProps {
    /** The message that failed to send, or whose edit or removal did. */
    mxEvent: MatrixEvent;
    /** The client that sends it. */
    client: MatrixClient;
}

/**
 * The red mark of a message that failed to send, and its menu: Resend sends again what failed, Delete takes it out
 * of the queue. What failed is the message's removal, its edit or the message itself, and both act on each of them,
 * as the message menu's Retry and Cancel do.
 */
export class FailedMessageMarkViewModel
    extends BaseViewModel<FailedMessageMarkViewSnapshot, FailedMessageMarkViewModelProps>
    implements FailedMessageMarkViewModelInterface
{
    public constructor(props: FailedMessageMarkViewModelProps) {
        super(props, { menuOpen: false });
    }

    /** Follows the tile to another event. */
    public setEvent(mxEvent: MatrixEvent): void {
        this.props = { ...this.props, mxEvent };
    }

    public setMenuOpen = (menuOpen: boolean): void => {
        this.snapshot.merge({ menuOpen });
    };

    public resend = (): void => {
        resendFailed(this.props.client, this.props.mxEvent);
    };

    public delete = (): void => {
        cancelPending(this.props.client, this.props.mxEvent);
    };
}
