/*
Copyright 2024 New Vector Ltd.
Copyright 2023 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "test-utils-rtl";
import { EventType, getHttpUriForMxc, MatrixEvent, Room } from "matrix-js-sdk/src/matrix";
import fetchMock from "@fetch-mock/vitest";
import userEvent from "@testing-library/user-event";

import {
    getMockClientWithEventEmitter,
    mockClientMethodsCrypto,
    mockClientMethodsDevice,
    mockClientMethodsServer,
    mockClientMethodsUser,
    withClientContextRenderOptions,
} from "test-utils";
import { RoomPermalinkCreator } from "../../../utils/permalinks/Permalinks";
import SettingsStore from "../../../settings/SettingsStore";
import MStickerBody from "./MStickerBody";
import { openStickerSheetForEvent } from "../../../telement/stickers/StickerPackSheet";

vi.mock("../../../telement/stickers/StickerPackSheet", () => ({ openStickerSheetForEvent: vi.fn() }));

describe("<MStickerBody/>", () => {
    const userId = "@user:server";
    const deviceId = "DEADB33F";
    const cli = getMockClientWithEventEmitter({
        ...mockClientMethodsUser(userId),
        ...mockClientMethodsServer(),
        ...mockClientMethodsDevice(deviceId),
        ...mockClientMethodsCrypto(),
        baseUrl: "https://server",
        getRoom: vi.fn(),
        getRooms: vi.fn().mockReturnValue([]),
        getIgnoredUsers: vi.fn(),
        getVersions: vi.fn().mockResolvedValue({
            unstable_features: {
                "org.matrix.msc3882": true,
                "org.matrix.msc3886": true,
            },
        }),
    });
    const url = "https://server/_matrix/media/v3/download/server/sticker";
    // eslint-disable-next-line no-restricted-properties
    cli.mxcUrlToHttp.mockImplementation(
        (mxcUrl: string, width?: number, height?: number, resizeMethod?: string, allowDirectLinks?: boolean) => {
            return getHttpUriForMxc("https://server", mxcUrl, width, height, resizeMethod, allowDirectLinks);
        },
    );
    const mediaEvent = new MatrixEvent({
        room_id: "!room:server",
        sender: userId,
        type: EventType.RoomMessage,
        content: {
            body: "sticker description",
            info: {
                w: 40,
                h: 50,
            },
            file: {
                url: "mxc://server/sticker",
            },
        },
    });

    const props = {
        onMessageAllowed: vi.fn(),
        permalinkCreator: new RoomPermalinkCreator(new Room(mediaEvent.getRoomId()!, cli, cli.getUserId()!)),
    };

    beforeEach(() => {
        vi.spyOn(SettingsStore, "getValue").mockRestore();
        fetchMock.mockReset();
    });

    // Telement: the pack preview on click says what the tooltip said, as in Telegram
    it("shows no tooltip, and opens the sticker's pack when clicked", async () => {
        fetchMock.getOnce(url, { status: 200 });
        render(<MStickerBody {...props} mxEvent={mediaEvent} />, withClientContextRenderOptions(cli));

        await userEvent.hover(screen.getByRole("img"));
        expect(screen.queryByRole("tooltip")).toBeNull();
        await userEvent.click(screen.getByRole("button"));

        expect(openStickerSheetForEvent).toHaveBeenCalledWith(cli, mediaEvent);
    });

    // Telement
    describe("size and animation", () => {
        const sticker = (info: object, url = "mxc://server/sticker") =>
            new MatrixEvent({
                room_id: "!room:server",
                sender: userId,
                type: EventType.Sticker,
                event_id: "$sticker",
                content: { body: "🥳", url, info },
            });

        const loaded = async (event: MatrixEvent): Promise<HTMLImageElement> => {
            fetchMock.get(/\/server\/(sticker|still)$/, { status: 200 });
            render(<MStickerBody {...props} mxEvent={event} />, withClientContextRenderOptions(cli));
            const image = (await screen.findByRole("img", { name: "🥳" })) as HTMLImageElement;
            fireEvent.load(image);
            return image;
        };

        const mockAnimation = (loop: boolean, reducedMotion = false): void => {
            const getValue = SettingsStore.getValue.bind(SettingsStore);
            vi.spyOn(SettingsStore, "getValue").mockImplementation((name, ...rest) =>
                name === "Stickers.loopAnimated" ? loop : getValue(name, ...rest),
            );
            vi.spyOn(window, "matchMedia").mockImplementation(
                (query) =>
                    ({
                        matches: reducedMotion && query.includes("reduce"),
                        addEventListener: vi.fn(),
                        removeEventListener: vi.fn(),
                    }) as unknown as MediaQueryList,
            );
        };

        // As Telement uploads them: with its first frame as a still thumbnail
        const ANIMATED = {
            w: 256,
            h: 128,
            mimetype: "image/gif",
            is_animated: true,
            thumbnail_url: "mxc://server/still",
            thumbnail_info: { w: 256, h: 128, mimetype: "image/png" },
        };

        it("fits every sticker in Telegram's 208px box, whatever its info says", async () => {
            const image = await loaded(sticker({ w: 256, h: 128, mimetype: "image/webp", size: 1000 }));

            const box = image.closest<HTMLElement>(".mx_MImageBody_thumbnail_container")!;
            expect(box.style).toMatchObject({ maxWidth: "208px", maxHeight: "104px", aspectRatio: "208 / 104" });
        });

        it("loops an animated sticker while looping is on", async () => {
            mockAnimation(true);
            const image = await loaded(sticker(ANIMATED));

            expect(image.src).toContain("/sticker");
            expect(screen.queryByText("GIF")).toBeNull();
        });

        it("shows an animated sticker's still, and plays it while hovered, with looping off", async () => {
            mockAnimation(false);
            const image = await loaded(sticker(ANIMATED));

            await waitFor(() => expect(image.src).toContain("/still"));
            expect(screen.queryByText("GIF")).toBeNull();
            await userEvent.hover(image);
            expect(image.src).toContain("/sticker");
        });

        it("keeps an animated sticker still, hovered or not, when the system asks for reduced motion", async () => {
            mockAnimation(true, true);
            const image = await loaded(sticker(ANIMATED));

            await waitFor(() => expect(image.src).toContain("/still"));
            await userEvent.hover(image);
            expect(image.src).toContain("/still");
        });

        describe("a video sticker", () => {
            // As Telement sends them: its WebM, both animated flags and its first frame as a still thumbnail
            const VIDEO = {
                "w": 256,
                "h": 150,
                "mimetype": "video/webm",
                "is_animated": true,
                "org.matrix.msc4230.is_animated": true,
                "thumbnail_url": "mxc://server/still",
                "thumbnail_info": { w: 256, h: 150, mimetype: "image/webp" },
            };

            const rendered = (info: object = VIDEO): HTMLElement => {
                fetchMock.get(/\/server\/(sticker|still)$/, { status: 200 });
                return render(<MStickerBody {...props} mxEvent={sticker(info)} />, withClientContextRenderOptions(cli))
                    .container;
            };

            const video = (container: HTMLElement): HTMLVideoElement | null =>
                container.querySelector("video.mx_MImageBody_thumbnail");

            it("loops in a muted video while looping is on, in Telegram's box", async () => {
                mockAnimation(true);
                const container = rendered();

                const element = await waitFor(() => video(container)!);
                expect(element.src).toContain("/sticker");
                expect(element.muted).toBe(true);
                expect(element.loop).toBe(true);
                expect(element.getAttribute("poster")).toContain("/still");
                expect(element.closest<HTMLElement>(".mx_MImageBody_thumbnail_container")!.style).toMatchObject({
                    maxWidth: "208px",
                    maxHeight: "122px",
                });
                // Its still is part of the video, which the message menu doesn't copy as a picture
                expect(element.closest(".mx_MStickerBody_video")).not.toBeNull();
                // Named by its text, as the video has none
                expect(screen.getByRole("button", { name: "🥳" })).toContainElement(element);
                expect(screen.queryByText("GIF")).toBeNull();
            });

            it("shows its still, and plays the video while hovered, with looping off", async () => {
                mockAnimation(false);
                const container = rendered();

                const still = (await screen.findByRole("img", { name: "🥳" })) as HTMLImageElement;
                fireEvent.load(still);
                await waitFor(() => expect(still.src).toContain("/still"));
                expect(video(container)).toBeNull();
                await userEvent.hover(still);
                expect(video(container)!.src).toContain("/sticker");
            });

            it("stays on its still, hovered or not, when the system asks for reduced motion", async () => {
                mockAnimation(true, true);
                const container = rendered();

                const still = (await screen.findByRole("img", { name: "🥳" })) as HTMLImageElement;
                fireEvent.load(still);
                await userEvent.hover(still);
                expect(still.src).toContain("/still");
                expect(video(container)).toBeNull();
            });

            it("shows its video's first frame when it carries no still, as the server can't make one", async () => {
                mockAnimation(true, true);
                const container = rendered({ w: 256, h: 256, mimetype: "video/webm" });

                const element = await waitFor(() => video(container)!);
                expect(element.src).toContain("/sticker");
                expect(element.paused).toBe(true);
                expect(screen.queryByRole("img", { name: "🥳" })).toBeNull();
            });
        });
    });
});
