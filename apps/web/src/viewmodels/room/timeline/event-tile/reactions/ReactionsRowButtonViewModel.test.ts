/*
 * Copyright 2026 Element Creations Ltd.
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
 * Please see LICENSE files in the repository root for full details.
 */

// @vitest-environment happy-dom

import {
    EventType,
    type MatrixClient,
    type MatrixEvent,
    RelationType,
    type Room,
    type RoomMember,
} from "matrix-js-sdk/src/matrix";
import { vi, describe, it, expect, beforeEach, afterEach, onTestFinished } from "vitest";
import { createTestClient, mkEvent, mkStubRoom, tearDownAfterTest } from "test-utils";

import { ReactionsRowButtonViewModel, type ReactionsRowButtonViewModelProps } from "./ReactionsRowButtonViewModel";
import { type ReactionsRowButtonTooltipViewModel } from "./ReactionsRowButtonTooltipViewModel";
import dis from "../../../../../dispatcher/dispatcher";
import DMRoomMap from "../../../../../utils/DMRoomMap";
import SettingsStore from "../../../../../settings/SettingsStore";

vi.mock("../../../../../dispatcher/dispatcher");
vi.mock("../../../../../customisations/Media", () => ({
    mediaFromMxc: vi.fn((mxc: string) => ({
        getThumbnailOfSourceHttp: (width: number, height: number, mode: string, animated?: boolean) =>
            `https://example.org/_matrix/media/thumbnail/${mxc.slice("mxc://".length)}?${width}x${height}&${mode}${animated === undefined ? "" : `&animated=${animated}`}`,
    })),
}));

describe("ReactionsRowButtonViewModel", () => {
    let client: MatrixClient;
    let room: Room;
    let mxEvent: MatrixEvent;

    const createReactionEvent = (senderId: string, key = "👍"): MatrixEvent => {
        return mkEvent({
            event: true,
            type: "m.reaction",
            room: room.roomId,
            user: senderId,
            content: {
                "m.relates_to": {
                    rel_type: "m.annotation",
                    event_id: mxEvent.getId(),
                    key,
                },
            },
        });
    };

    const createProps = (overrides?: Partial<ReactionsRowButtonViewModelProps>): ReactionsRowButtonViewModelProps => ({
        client,
        mxEvent,
        content: "👍",
        count: 2,
        reactionEvents: [createReactionEvent("@alice:example.org"), createReactionEvent("@bob:example.org")],
        disabled: false,
        customReactionImagesEnabled: false,
        ...overrides,
    });

    const getTooltipVm = (vm: ReactionsRowButtonViewModel): ReactionsRowButtonTooltipViewModel =>
        vm.getSnapshot().tooltipVm as ReactionsRowButtonTooltipViewModel;
    const getAriaLabel = (vm: ReactionsRowButtonViewModel): string | undefined =>
        (vm.getSnapshot() as { ariaLabel?: string }).ariaLabel;

    beforeEach(() => {
        vi.clearAllMocks();
        client = createTestClient();
        room = mkStubRoom("!room:example.org", "Test Room", client);
        vi.spyOn(client, "getRoom").mockReturnValue(room);
        mxEvent = mkEvent({
            event: true,
            type: "m.room.message",
            room: room.roomId,
            user: "@sender:example.org",
            content: { body: "Test message", msgtype: "m.text" },
        });
    });

    it("updates count with merge and does not touch tooltip props", () => {
        const vm = tearDownAfterTest(new ReactionsRowButtonViewModel(createProps()));
        const tooltipSetPropsSpy = vi.spyOn(getTooltipVm(vm), "setProps");
        const listener = vi.fn();
        vm.subscribe(listener);

        vm.setCount(5);

        expect(vm.getSnapshot().count).toBe(5);
        expect(listener).toHaveBeenCalledTimes(1);
        expect(tooltipSetPropsSpy).not.toHaveBeenCalled();

        vm.setCount(6);

        expect(listener).toHaveBeenCalledTimes(2);
    });

    describe("the people who reacted", () => {
        const member = (userId: string, name: string, mxc?: string): RoomMember =>
            ({ userId, name, getMxcAvatarUrl: () => mxc }) as unknown as RoomMember;

        beforeEach(() => {
            vi.spyOn(room, "getMember").mockImplementation(
                (userId: string) =>
                    ({
                        "@alice:example.org": member("@alice:example.org", "Alice", "mxc://example.org/alice"),
                        "@bob:example.org": member("@bob:example.org", "Bob"),
                    })[userId] ?? null,
            );
        });

        afterEach(() => {
            DMRoomMap.setShared(undefined as unknown as DMRoomMap);
        });

        it("are shown as avatars, in the order they reacted, while there are three or fewer", () => {
            const vm = new ReactionsRowButtonViewModel(
                createProps({
                    reactionEvents: [
                        createReactionEvent("@alice:example.org"),
                        createReactionEvent("@bob:example.org"),
                        createReactionEvent("@carol:example.org"),
                    ],
                    count: 3,
                }),
            );
            tearDownAfterTest(vm);

            expect(vm.getSnapshot().reactors).toEqual([
                {
                    id: "@alice:example.org",
                    name: "Alice",
                    avatarUrl: "https://example.org/_matrix/media/thumbnail/example.org/alice?16x16&crop",
                },
                { id: "@bob:example.org", name: "Bob", avatarUrl: undefined },
                { id: "@carol:example.org", name: "@carol:example.org", avatarUrl: undefined },
            ]);
        });

        it("are shown without avatar images in low bandwidth mode", () => {
            const getValue = vi.spyOn(SettingsStore, "getValue").mockImplementation((name) => name === "lowBandwidth");
            onTestFinished(() => getValue.mockRestore());

            const vm = new ReactionsRowButtonViewModel(createProps());
            tearDownAfterTest(vm);

            expect(vm.getSnapshot().reactors).toEqual([
                { id: "@alice:example.org", name: "Alice", avatarUrl: undefined },
                { id: "@bob:example.org", name: "Bob", avatarUrl: undefined },
            ]);
        });

        it("are counted once each", () => {
            const vm = new ReactionsRowButtonViewModel(
                createProps({
                    reactionEvents: [
                        createReactionEvent("@alice:example.org"),
                        createReactionEvent("@alice:example.org"),
                    ],
                }),
            );
            tearDownAfterTest(vm);

            expect(vm.getSnapshot().reactors?.map(({ id }) => id)).toEqual(["@alice:example.org"]);
        });

        it("leave the count to stand for them once there are more than three", () => {
            const vm = new ReactionsRowButtonViewModel(
                createProps({
                    reactionEvents: ["@a:x", "@b:x", "@c:x", "@d:x"].map((userId) => createReactionEvent(userId)),
                    count: 4,
                }),
            );
            tearDownAfterTest(vm);

            expect(vm.getSnapshot().reactors).toBeUndefined();
        });

        it("are shown as avatars in a direct chat too", () => {
            DMRoomMap.setShared({
                getUserIdForRoomId: (roomId: string) => (roomId === room.roomId ? "@bob:example.org" : undefined),
            } as unknown as DMRoomMap);

            const vm = new ReactionsRowButtonViewModel(createProps());
            tearDownAfterTest(vm);

            expect(vm.getSnapshot().reactors?.map(({ name }) => name)).toEqual(["Alice", "Bob"]);
        });

        it("follow the reactions as they change", () => {
            const vm = new ReactionsRowButtonViewModel(
                createProps({ reactionEvents: [createReactionEvent("@alice:example.org")], count: 1 }),
            );
            tearDownAfterTest(vm);
            const listener = vi.fn();
            vm.subscribe(listener);

            vm.setReactionData("👍", [
                createReactionEvent("@alice:example.org"),
                createReactionEvent("@bob:example.org"),
            ]);

            expect(listener).toHaveBeenCalled();
            expect(vm.getSnapshot().reactors?.map(({ name }) => name)).toEqual(["Alice", "Bob"]);
        });
    });

    it("includes an ariaLabel in the snapshot", () => {
        const vm = tearDownAfterTest(new ReactionsRowButtonViewModel(createProps()));

        expect(getAriaLabel(vm)).toContain("reacted with 👍");
    });

    it("falls back when no room is available", () => {
        vi.spyOn(client, "getRoom").mockReturnValue(null);

        const vm = tearDownAfterTest(new ReactionsRowButtonViewModel(createProps()));

        expect(getAriaLabel(vm)).toBeUndefined();
        expect(vm.getSnapshot().content).toBe("👍");
        expect(vm.getSnapshot().count).toBe(2);
    });

    it.each([true, false])(
        "renders custom reaction images with shortcode labels when enabled, autoplayGifs: %s",
        (autoplayGifs) => {
            const getValue = vi
                .spyOn(SettingsStore, "getValue")
                .mockImplementation((name) => name === "autoplayGifs" && autoplayGifs);
            onTestFinished(() => getValue.mockRestore());

            const reactionEvent = createReactionEvent("@alice:example.org", "mxc://example.org/reaction");
            reactionEvent.getContent()["shortcode"] = "party";

            const vm = new ReactionsRowButtonViewModel(
                createProps({
                    content: "mxc://example.org/reaction",
                    reactionEvents: [reactionEvent],
                    customReactionImagesEnabled: true,
                }),
            );
            tearDownAfterTest(vm);

            expect(vm.getSnapshot()).toMatchObject({
                imageSrc: `https://example.org/_matrix/media/thumbnail/example.org/reaction?16x16&scale&animated=${autoplayGifs}`,
                imageAlt: "party",
            });
            expect(getAriaLabel(vm)).toContain("reacted with party");

            vm.setHoveredOrFocused(true);
            expect(vm.getSnapshot().imageSrc).toBe(
                "https://example.org/_matrix/media/thumbnail/example.org/reaction?16x16&scale&animated=true",
            );
            vm.setHoveredOrFocused(false);
            expect(vm.getSnapshot().imageSrc).toBe(
                `https://example.org/_matrix/media/thumbnail/example.org/reaction?16x16&scale&animated=${autoplayGifs}`,
            );
        },
    );

    it("updates selected state with myReactionEvent without touching tooltip props", () => {
        const vm = tearDownAfterTest(new ReactionsRowButtonViewModel(createProps()));
        const tooltipSetPropsSpy = vi.spyOn(getTooltipVm(vm), "setProps");
        const listener = vi.fn();
        vm.subscribe(listener);
        const myReactionEvent = createReactionEvent("@me:example.org");

        vm.setMyReactionEvent(myReactionEvent);

        expect(vm.getSnapshot().isSelected).toBe(true);
        expect(listener).toHaveBeenCalledTimes(1);
        expect(tooltipSetPropsSpy).not.toHaveBeenCalled();
    });

    it("updates disabled state without touching tooltip props", () => {
        const vm = tearDownAfterTest(new ReactionsRowButtonViewModel(createProps({ disabled: false })));
        const tooltipSetPropsSpy = vi.spyOn(getTooltipVm(vm), "setProps");

        vm.setDisabled(true);

        expect(vm.getSnapshot().isDisabled).toBe(true);
        expect(tooltipSetPropsSpy).not.toHaveBeenCalled();
    });

    it("setReactionData forwards to tooltip via setProps and updates snapshot content", () => {
        const vm = tearDownAfterTest(new ReactionsRowButtonViewModel(createProps()));
        const tooltipSetPropsSpy = vi.spyOn(getTooltipVm(vm), "setProps");
        const reactionEvents = [createReactionEvent("@carol:example.org", "👎")];

        vm.setReactionData("👎", reactionEvents, false);

        expect(vm.getSnapshot().content).toBe("👎");
        expect(tooltipSetPropsSpy).toHaveBeenCalledWith({
            content: "👎",
            reactionEvents,
            customReactionImagesEnabled: false,
        });

        vm.setReactionData("👎", reactionEvents, false);

        expect(tooltipSetPropsSpy).toHaveBeenCalledTimes(2);
    });

    it("redacts reaction on click when myReactionEvent exists", () => {
        const myReactionEvent = createReactionEvent("@me:example.org");
        const vm = tearDownAfterTest(new ReactionsRowButtonViewModel(createProps({ myReactionEvent })));

        vm.onClick();

        expect(client.redactEvent).toHaveBeenCalledWith(room.roomId, myReactionEvent.getId());
        expect(client.sendEvent).not.toHaveBeenCalled();
    });

    it("sends reaction and dispatches message_sent when no myReactionEvent exists", () => {
        const vm = tearDownAfterTest(new ReactionsRowButtonViewModel(createProps()));

        vm.onClick();

        expect(client.sendEvent).toHaveBeenCalledWith(room.roomId, EventType.Reaction, {
            "m.relates_to": {
                rel_type: RelationType.Annotation,
                event_id: mxEvent.getId(),
                key: "👍",
            },
        });
        expect(dis.dispatch).toHaveBeenCalledWith({ action: "message_sent" });
    });

    it("does nothing on click when disabled", () => {
        const vm = tearDownAfterTest(new ReactionsRowButtonViewModel(createProps({ disabled: true })));

        vm.onClick();

        expect(client.redactEvent).not.toHaveBeenCalled();
        expect(client.sendEvent).not.toHaveBeenCalled();
        expect(dis.dispatch).not.toHaveBeenCalled();
    });
});
