/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import EventEmitter from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MatrixEvent } from "matrix-js-sdk/src/matrix";

import { MessagePlayerViewModel } from "./MessagePlayerViewModel";
import { type MessagePlayer, MessagePlayerEvent } from "../../../telement/player/MessagePlayer";
import { type PlayerTrack } from "../../../telement/player/PlayerTrack";
import defaultDispatcher from "../../../dispatcher/dispatcher";
import { Action } from "../../../dispatcher/actions";
import { setPlaybackSpeed } from "../../../telement/media/playbackSpeed";

vi.mock("../../../telement/media/playbackSpeed", () => ({ setPlaybackSpeed: vi.fn() }));

describe("MessagePlayerViewModel", () => {
    let player: EventEmitter & {
        track: PlayerTrack | null;
        hasPrevious: boolean;
        hasNext: boolean;
        playbackSpeed: number;
        toggle: ReturnType<typeof vi.fn>;
        previous: ReturnType<typeof vi.fn>;
        next: ReturnType<typeof vi.fn>;
        close: ReturnType<typeof vi.fn>;
        seek: ReturnType<typeof vi.fn>;
    };
    let vm: MessagePlayerViewModel;

    const event = {
        getId: () => "$voice",
        getRoomId: () => "!room:example.org",
        getSender: () => "@leo:example.org",
        sender: { name: "Leo" },
    } as unknown as MatrixEvent;
    const track = (fields: Partial<PlayerTrack>): PlayerTrack =>
        ({ event, kind: "voice", playing: true, positionSeconds: 6, durationSeconds: 15, ...fields }) as PlayerTrack;

    beforeEach(() => {
        player = Object.assign(new EventEmitter(), {
            track: track({}),
            hasPrevious: false,
            hasNext: true,
            playbackSpeed: 1.5,
            toggle: vi.fn(),
            previous: vi.fn(),
            next: vi.fn(),
            close: vi.fn(),
            seek: vi.fn(),
        });
        vm = new MessagePlayerViewModel({ player: player as unknown as MessagePlayer });
    });

    afterEach(() => {
        vm.dispose();
        vi.restoreAllMocks();
    });

    it("shows who sent the message that plays, how far it has played and at what speed", () => {
        expect(vm.getSnapshot()).toEqual({
            sender: "Leo",
            kind: "voice",
            playing: true,
            progress: 0.4,
            time: "0:06",
            hasPrevious: false,
            hasNext: true,
            speed: 1.5,
        });
    });

    it("follows the player as the message plays on, pauses, or another one plays", () => {
        player.track = track({ kind: "video", playing: false, positionSeconds: 75, durationSeconds: 100 });
        player.hasPrevious = true;
        player.emit(MessagePlayerEvent.Update);

        expect(vm.getSnapshot()).toMatchObject({ kind: "video", playing: false, progress: 0.75, time: "1:15" });
        expect(vm.getSnapshot().hasPrevious).toBe(true);
    });

    it("shows the time played in whole seconds, as videos do", () => {
        player.track = track({ positionSeconds: 59.6, durationSeconds: 100 });
        player.emit(MessagePlayerEvent.Update);

        expect(vm.getSnapshot().time).toBe("0:59");
    });

    it("plays, steps, seeks, changes the speed and closes through the player", () => {
        vm.togglePlay();
        vm.previous();
        vm.next();
        vm.seek(0.5);
        vm.setSpeed(2.2);
        vm.close();

        expect(player.toggle).toHaveBeenCalled();
        expect(player.previous).toHaveBeenCalled();
        expect(player.next).toHaveBeenCalled();
        expect(player.seek).toHaveBeenCalledWith(7.5);
        expect(setPlaybackSpeed).toHaveBeenCalledWith(2.2);
        expect(player.close).toHaveBeenCalled();
    });

    it("shows the message in its chat", () => {
        const dispatch = vi.spyOn(defaultDispatcher, "dispatch");

        vm.openMessage();

        expect(dispatch).toHaveBeenCalledWith({
            action: Action.ViewRoom,
            room_id: "!room:example.org",
            event_id: "$voice",
            highlighted: true,
            scroll_into_view: true,
        });
    });

    it("stops following the player once disposed", () => {
        vm.dispose();
        player.track = track({ playing: false });
        player.emit(MessagePlayerEvent.Update);

        expect(vm.getSnapshot().playing).toBe(true);
    });
});
