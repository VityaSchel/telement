/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";
import { EventStatus, type MatrixClient, MatrixEvent } from "matrix-js-sdk/src/matrix";

import Resend from "../../Resend";
import { cancelPending, resendFailed } from "./pendingEvents";

describe("pendingEvents", () => {
    const client = {} as MatrixClient;
    const event = (eventId: string, status: EventStatus | null): MatrixEvent => {
        const mxEvent = new MatrixEvent({ type: "m.room.message", event_id: eventId, content: { body: "Hi" } });
        mxEvent.setStatus(status);
        return mxEvent;
    };
    const messageWith = (
        status: EventStatus | null,
        edit: MatrixEvent | null,
        removal: MatrixEvent | null = null,
    ): MatrixEvent => {
        const message = event("$message", status);
        vi.spyOn(message, "replacingEvent").mockReturnValue(edit);
        vi.spyOn(message, "localRedactionEvent").mockReturnValue(removal);
        return message;
    };

    let resend: MockInstance<typeof Resend.resend>;
    let removeFromQueue: MockInstance<typeof Resend.removeFromQueue>;

    beforeEach(() => {
        resend = vi.spyOn(Resend, "resend").mockResolvedValue();
        removeFromQueue = vi.spyOn(Resend, "removeFromQueue").mockImplementation(() => {});
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("sends a failed message again before its failed edit, and cancels the edit before the message", () => {
        const edit = event("$edit", EventStatus.NOT_SENT);
        const message = messageWith(EventStatus.NOT_SENT, edit);

        resendFailed(client, message);
        cancelPending(client, message);

        expect(resend.mock.calls).toEqual([
            [client, message],
            [client, edit],
        ]);
        expect(removeFromQueue.mock.calls).toEqual([
            [client, edit],
            [client, message],
        ]);
    });

    it.each([EventStatus.SENDING, EventStatus.SENT])(
        "sends only the failed edit again while the message's removal is %s",
        (status) => {
            const edit = event("$edit", EventStatus.NOT_SENT);

            resendFailed(client, messageWith(null, edit, event("$removal", status)));

            expect(resend).toHaveBeenCalledExactlyOnceWith(client, edit);
        },
    );

    it("cancels the removal first, and checks each one just before cancelling it", () => {
        const removal = event("$removal", EventStatus.QUEUED);
        const edit = event("$edit", EventStatus.QUEUED);
        const message = messageWith(EventStatus.QUEUED, edit, removal);
        // Cancelling the removal sends the edit on its way
        removeFromQueue.mockImplementationOnce(() => edit.setStatus(EventStatus.SENDING));

        cancelPending(client, message);

        expect(removeFromQueue.mock.calls).toEqual([
            [client, removal],
            [client, message],
        ]);
    });

    it("does nothing once nothing is left to send", () => {
        const message = messageWith(null, event("$edit", EventStatus.SENDING), event("$removal", EventStatus.SENT));

        resendFailed(client, message);
        cancelPending(client, message);

        expect(resend).not.toHaveBeenCalled();
        expect(removeFromQueue).not.toHaveBeenCalled();
    });
});
