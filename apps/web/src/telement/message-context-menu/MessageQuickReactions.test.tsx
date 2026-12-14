/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "test-utils-rtl";
import {
    EventType,
    type MatrixClient,
    MatrixEvent,
    MatrixEventEvent,
    Relations,
    RelationType,
} from "matrix-js-sdk/src/matrix";
import { stubClient } from "test-utils";

import { TimelineRenderingType } from "../../contexts/RoomContext";
import * as recent from "../../emojipicker/recent";
import { MessageQuickReactions } from "./MessageQuickReactions";

vi.mock("../../dispatcher/dispatcher");
vi.mock("../../emojipicker/recent", () => ({ get: vi.fn(), add: vi.fn() }));

const roomId = "!room:example.org";
const messageId = "$message";

describe("MessageQuickReactions", () => {
    let client: MatrixClient;
    let reactions: Relations;

    const message = new MatrixEvent({ type: EventType.RoomMessage, room_id: roomId, event_id: messageId });

    function ownReaction(key: string): MatrixEvent {
        return new MatrixEvent({
            type: EventType.Reaction,
            room_id: roomId,
            event_id: `$own-${key}`,
            sender: client.getSafeUserId(),
            content: { "m.relates_to": { rel_type: RelationType.Annotation, event_id: messageId, key } },
        });
    }

    function renderReactions(): void {
        render(
            <MessageQuickReactions
                mxEvent={message}
                reactions={reactions}
                canSelfRedact={true}
                timelineRenderingType={TimelineRenderingType.Room}
                onShowAllReactions={vi.fn()}
                onFinished={vi.fn()}
            />,
        );
    }

    beforeEach(() => {
        client = stubClient();
        vi.mocked(recent.get).mockReturnValue([]);
        reactions = new Relations(RelationType.Annotation, EventType.Reaction, client);
    });

    afterEach(() => {
        vi.resetAllMocks();
    });

    it("marks a reaction the user adds from another session while the menu is open, and removes it when chosen", async () => {
        renderReactions();
        const thumbsUp = screen.getByRole("menuitemcheckbox", { name: "👍" });
        expect(thumbsUp).toHaveAttribute("aria-checked", "false");

        const reaction = ownReaction("👍");
        await act(() => reactions.addEvent(reaction));
        expect(thumbsUp).toHaveAttribute("aria-checked", "true");
        fireEvent.click(thumbsUp);

        expect(client.redactEvent).toHaveBeenCalledWith(roomId, reaction.getId());
        expect(client.sendEvent).not.toHaveBeenCalled();
    });

    it.each([
        ["removed", (reaction: MatrixEvent) => reactions.removeEvent(reaction)],
        ["redacted", (reaction: MatrixEvent) => reaction.emit(MatrixEventEvent.BeforeRedaction, reaction, reaction)],
    ])("unmarks a reaction the user's other session has %s while the menu is open", async (_, remove) => {
        const reaction = ownReaction("❤️");
        await reactions.addEvent(reaction);
        renderReactions();
        const heart = screen.getByRole("menuitemcheckbox", { name: "❤️" });
        expect(heart).toHaveAttribute("aria-checked", "true");

        await act(async () => {
            await remove(reaction);
        });
        expect(heart).toHaveAttribute("aria-checked", "false");
    });
});
