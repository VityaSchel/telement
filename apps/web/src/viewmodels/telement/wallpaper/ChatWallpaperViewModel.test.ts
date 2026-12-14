/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    EventStatus,
    EventType,
    MatrixEvent,
    RelationType,
    type Room,
    RoomEvent,
    TypedEventEmitter,
} from "matrix-js-sdk/src/matrix";

import SettingsStore from "../../../settings/SettingsStore";
import { SETTINGS } from "../../../settings/Settings";
import { SettingLevel } from "../../../settings/SettingLevel";
import { Layout } from "../../../settings/enums/Layout";
import { CHAT_WALLPAPER_PATTERN_URL } from "../../../telement/wallpaper/patternUrl";
import { ChatWallpaperViewModel } from "./ChatWallpaperViewModel";

describe("ChatWallpaperViewModel", () => {
    const roomId = "!room:server.org";
    let room: TypedEventEmitter<string, Record<string, (...args: unknown[]) => void>> & Room;
    let reducedMotion: boolean;
    let created: ChatWallpaperViewModel | undefined;

    function message(content: Record<string, unknown> = {}, type: string = EventType.RoomMessage): MatrixEvent {
        const event = new MatrixEvent({
            type,
            room_id: roomId,
            sender: "@me:server.org",
            content: { msgtype: "m.text", body: "Hello", ...content },
        });
        event.setStatus(EventStatus.SENDING);
        return event;
    }

    function create(threadId?: string): ChatWallpaperViewModel {
        created = new ChatWallpaperViewModel({ room, threadId });
        return created;
    }

    /** Sends a new local echo, as the client does when a message is sent. */
    function send(event: MatrixEvent): void {
        room.emit(RoomEvent.LocalEchoUpdated, event, room);
    }

    beforeEach(async () => {
        room = Object.assign(new TypedEventEmitter(), { roomId }) as unknown as typeof room;
        reducedMotion = false;
        vi.spyOn(window, "matchMedia").mockImplementation(
            (query: string) => ({ matches: query.includes("reduced-motion") && reducedMotion }) as MediaQueryList,
        );
        await SettingsStore.setValue("layout", null, SettingLevel.DEVICE, Layout.Bubble);
        await SettingsStore.setValue("ChatWallpaper.preset", null, SettingLevel.DEVICE, "blue");
    });

    afterEach(async () => {
        created?.dispose();
        created = undefined;
        vi.restoreAllMocks();
        await SettingsStore.setValue("ChatWallpaper.preset", null, SettingLevel.DEVICE, null);
        await SettingsStore.setValue("layout", null, SettingLevel.DEVICE, null);
    });

    it("has no wallpaper until one is chosen, and keeps the choice on this device", async () => {
        await SettingsStore.setValue("ChatWallpaper.preset", null, SettingLevel.DEVICE, null);
        expect(SettingsStore.getValue("ChatWallpaper.preset")).toBe("none");
        expect(SETTINGS["ChatWallpaper.preset"].supportedLevels).toEqual([SettingLevel.DEVICE]);
        expect(create().getSnapshot()).toEqual({ preset: "none", step: 0, patternUrl: CHAT_WALLPAPER_PATTERN_URL });
    });

    it("shows the chosen wallpaper and follows the setting", async () => {
        const vm = create();
        expect(vm.getSnapshot().preset).toBe("blue");

        await SettingsStore.setValue("ChatWallpaper.preset", null, SettingLevel.DEVICE, "meadow");
        expect(vm.getSnapshot().preset).toBe("meadow");
    });

    it("draws no wallpaper in the modern and IRC layouts, which have no bubbles to keep messages readable on it", async () => {
        const vm = create();
        await SettingsStore.setValue("layout", null, SettingLevel.DEVICE, Layout.Group);
        expect(vm.getSnapshot().preset).toBe("none");

        await SettingsStore.setValue("layout", null, SettingLevel.DEVICE, Layout.IRC);
        expect(vm.getSnapshot().preset).toBe("none");

        await SettingsStore.setValue("layout", null, SettingLevel.DEVICE, Layout.Bubble);
        expect(vm.getSnapshot().preset).toBe("blue");
    });

    it("draws no wallpaper for a value that names none, such as one of a later version", async () => {
        await SettingsStore.setValue("ChatWallpaper.preset", null, SettingLevel.DEVICE, "aurora" as "blue");
        expect(create().getSnapshot().preset).toBe("none");
    });

    it("moves the gradient one step for each message you send in the room's timeline", () => {
        const vm = create();
        send(message());
        expect(vm.getSnapshot().step).toBe(1);

        send(message({}, EventType.Sticker));
        expect(vm.getSnapshot().step).toBe(2);
    });

    it("moves it for a poll you start", () => {
        const vm = create();
        const poll = new MatrixEvent({ type: "org.matrix.msc3381.poll.start", room_id: roomId, content: {} });
        poll.setStatus(EventStatus.SENDING);
        send(poll);
        expect(vm.getSnapshot().step).toBe(1);
    });

    it("leaves it for reactions, redactions, edits and later updates of a message being sent", () => {
        const vm = create();
        send(message({}, EventType.Reaction));
        send(message({}, EventType.RoomRedaction));
        send(message({ "m.relates_to": { rel_type: RelationType.Replace, event_id: "$edited" } }));

        const sent = message();
        sent.setStatus(EventStatus.SENT);
        room.emit(RoomEvent.LocalEchoUpdated, sent, room, "~local", EventStatus.SENDING);

        const queued = message();
        queued.setStatus(EventStatus.NOT_SENT);
        send(queued);

        expect(vm.getSnapshot().step).toBe(0);
    });

    it("moves only the gradient of the timeline the message was sent in", () => {
        const roomTimeline = create();
        const thread = new ChatWallpaperViewModel({ room, threadId: "$root" });
        const reply = message({ "m.relates_to": { rel_type: RelationType.Thread, event_id: "$root" } });

        send(reply);
        expect(thread.getSnapshot().step).toBe(1);
        expect(roomTimeline.getSnapshot().step).toBe(0);

        send(message());
        expect(thread.getSnapshot().step).toBe(1);
        expect(roomTimeline.getSnapshot().step).toBe(1);
        thread.dispose();
    });

    it("keeps the gradient still when motion is reduced", () => {
        reducedMotion = true;
        const vm = create();
        send(message());
        expect(vm.getSnapshot().step).toBe(0);
    });

    it("stops listening once disposed", () => {
        create().dispose();
        expect(room.listenerCount(RoomEvent.LocalEchoUpdated)).toBe(0);
    });
});
