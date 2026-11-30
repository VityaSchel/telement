/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { type Page } from "@playwright/test";
import { populateLocalStorageWithCredentials, routeConfigJson } from "@element-hq/element-web-playwright-common";

import { test, expect } from "../../element-web-test";
import { readSampleFileSync } from "../../sample-files";
import { getRoomList } from "../left-panel/room-list-panel/utils";
import { type ElementAppPage } from "../../pages/ElementAppPage";

const GIPHY_KEY = "test-giphy-key";
const PRIVACY_NOTICE = "GIFs come from GIPHY, which sees what you search for and your IP address.";

test.use({ displayName: "Alice", config: { giphy: { api_key: GIPHY_KEY } } });

/** A GIF as GIPHY's search and trending endpoints list it, numbers as strings, its files on GIPHY's media host. */
function giphyGif(index: number): object {
    const media = `https://media.giphy.com/media/test${index}`;
    return {
        id: `test${index}`,
        title: `Bounce ${index + 1} GIF by Telement`,
        alt_text: "",
        username: "telement",
        images: {
            fixed_height: { url: `${media}/200.gif?cid=test`, width: "360", height: "200", size: "2548" },
            fixed_height_still: { url: `${media}/200_s.gif?cid=test`, width: "360", height: "200" },
            original: { url: `${media}/giphy.gif?cid=test`, width: "360", height: "200", size: "2548" },
        },
    };
}

interface GiphyRouteOptions {
    /** The status GIPHY's API answers with. */
    status?: number;
    /** Holds the download of the GIF to send until it settles. */
    holdDownload?: Promise<void>;
}

/** Answers GIPHY's API and media hosts as GIPHY would, nine GIFs a list, and returns the API requests made. */
async function routeGiphy(page: Page, { status = 200, holdDownload }: GiphyRouteOptions = {}): Promise<URL[]> {
    const requests: URL[] = [];
    const cors = { "Access-Control-Allow-Origin": "*" };
    await page.context().route("https://api.giphy.com/v1/gifs/**", async (route) => {
        requests.push(new URL(route.request().url()));
        if (status !== 200) {
            await route.fulfill({ status, headers: cors, json: { data: [], meta: { status, msg: "Error" } } });
            return;
        }
        const data = Array.from({ length: 9 }, (_, index) => giphyGif(index));
        await route.fulfill({
            headers: cors,
            json: {
                data,
                pagination: { total_count: data.length, count: data.length, offset: 0 },
                meta: { status: 200, msg: "OK", response_id: "test" },
            },
        });
    });
    await page.context().route("https://media.giphy.com/media/**", async (route) => {
        const file = new URL(route.request().url()).pathname.split("/").pop();
        if (file === "giphy.gif") await holdDownload;
        await route.fulfill({
            headers: { ...cors, "Content-Type": "image/gif" },
            body: readSampleFileSync(file === "200_s.gif" ? "gif-bounce-still.gif" : "gif-bounce.gif", null),
        });
    });
    return requests;
}

/** Opens the composer's drawer on its GIFs tab. */
async function openGifsTab(page: Page, app: ElementAppPage): Promise<void> {
    await app.getComposer().getByRole("button", { name: "Emoji" }).click();
    await page.getByRole("tab", { name: "GIFs" }).click();
}

/** What a picture's message content holds: its URL, else its encrypted file. */
interface PictureContent {
    url?: string;
    file?: { url: string };
    [key: string]: unknown;
}

/** The content of the room's last message. */
function lastMessageContent(app: ElementAppPage, roomId: string): Promise<PictureContent> {
    return app.client.evaluate(
        (client, roomId) =>
            client
                .getRoom(roomId)!
                .getLiveTimeline()
                .getEvents()
                .findLast((event) => event.getType() === "m.room.message")!
                .getContent(),
        roomId,
    );
}

test.describe("GIFs", () => {
    test(
        "finds GIFs on GIPHY and sends one, which another member sees and which joins the user's GIFs",
        { tag: "@screenshot" },
        async ({ page, app, user, homeserver, browser, config }) => {
            // Two Element Web sessions and an upload: beyond the default budget
            test.setTimeout(150_000);
            let releaseDownload!: () => void;
            const requests = await routeGiphy(page, {
                holdDownload: new Promise((resolve) => (releaseDownload = resolve)),
            });
            // GIFs stay on their first frame, which the screenshot can compare
            await page.emulateMedia({ reducedMotion: "reduce" });

            const bob = await homeserver.registerUser("bob-gifs", "password", "Bob");
            const roomId = await app.client.createRoom({ name: "GIF room", invite: [bob.userId] });
            await homeserver.csApi.request("POST", `/v3/join/${roomId}`, bob.accessToken, {});
            await app.viewRoomById(roomId);

            await openGifsTab(page, app);
            const tab = page.getByRole("region", { name: "GIFs" });
            await expect(tab.getByRole("note")).toHaveText(PRIVACY_NOTICE);
            await expect(tab.getByRole("tab", { name: "Trending" })).toHaveAttribute("aria-selected", "true");
            await expect(tab.getByRole("button", { name: "Bounce 9 GIF by Telement" })).toBeVisible();
            expect(requests[0].pathname).toBe("/v1/gifs/trending");
            expect(requests[0].searchParams.get("api_key")).toBe(GIPHY_KEY);
            expect(requests[0].searchParams.get("rating")).toBe("r");
            await page.mouse.move(0, 0);
            await expect(page.locator(".mx_TelementComposerDrawer")).toMatchScreenshot("drawer.png");

            // The search goes to GIPHY once, after a pause in typing
            const searched = page.waitForRequest((request) => request.url().includes("/v1/gifs/search"));
            await tab.getByRole("textbox", { name: "Search GIFs" }).pressSequentially("cat", { delay: 50 });
            const search = new URL((await searched).url());
            expect(search.searchParams.get("q")).toBe("cat");
            expect(search.searchParams.get("rating")).toBe("r");
            await expect(tab.getByRole("button", { name: "Bounce 2 GIF by Telement" })).toBeVisible();
            expect(
                requests.filter((url) => url.pathname.endsWith("/search")).map((url) => url.searchParams.get("q")),
            ).toEqual(["cat"]);

            await tab.getByRole("button", { name: "Bounce 2 GIF by Telement" }).click();
            await expect(tab).not.toBeVisible();
            await expect(page.locator(".mx_RoomView_body .mx_UploadBar")).toContainText("Preparing GIF…");
            releaseDownload();
            await expect(page.locator(".mx_RoomView_MessageList").getByRole("img", { name: "GIF" })).toBeVisible();
            await expect(page.locator(".mx_RoomView_body .mx_UploadBar")).toHaveCount(0);
            const content = await lastMessageContent(app, roomId);
            expect(content).toMatchObject({
                msgtype: "m.image",
                body: "GIF",
                info: { "mimetype": "image/gif", "is_animated": true, "org.matrix.msc4230.is_animated": true },
            });
            expect(content.url).toMatch(/^mxc:\/\//);
            expect(content.file).toBeUndefined();

            const bobContext = await browser.newContext({ baseURL: new URL(page.url()).origin });
            const bobPage = await bobContext.newPage();
            await routeConfigJson(bobContext, homeserver.baseUrl, config);
            await populateLocalStorageWithCredentials(bobPage, bob);
            await bobPage.goto(`/#/room/${roomId}`);
            // A fresh session takes a while to sync
            await expect(bobPage.locator(".mx_RoomView_MessageList").getByRole("img", { name: "GIF" })).toBeVisible({
                timeout: 30_000,
            });
            await expect(getRoomList(bobPage).getByText("Alice: GIF")).toBeVisible();
            await bobContext.close();

            // The drawer reopens on the GIFs tab, on the user's GIFs, which hold the GIF sent
            await app.getComposer().getByRole("button", { name: "Emoji" }).click();
            await expect(tab.getByRole("tab", { name: "Your GIFs" })).toHaveAttribute("aria-selected", "true");
            await expect(tab.getByRole("grid").getByRole("button")).toHaveCount(1);

            // Its menu there removes it, and with the user's last GIF their list leaves the strip
            await tab.getByRole("grid").getByRole("button").click({ button: "right" });
            await page
                .getByRole("menu", { name: "GIF options" })
                .getByRole("menuitem", { name: "Remove from GIFs" })
                .click();
            await expect(page.getByRole("alert").getByText("GIF removed")).toBeVisible();
            await expect(tab.getByRole("tab", { name: "Your GIFs" })).toHaveCount(0);
            await expect(tab.getByRole("tab", { name: "Trending" })).toHaveAttribute("aria-selected", "true");
        },
    );

    test("sends an encrypted copy into an encrypted room, keeping an unencrypted one in the user's GIFs", async ({
        page,
        app,
        user,
    }) => {
        await routeGiphy(page);
        const roomId = await app.client.createRoom({
            name: "Secret GIFs",
            initial_state: [
                { type: "m.room.encryption", state_key: "", content: { algorithm: "m.megolm.v1.aes-sha2" } },
            ],
        });
        await app.viewRoomById(roomId);
        await expect
            .poll(() =>
                app.client.evaluate((client, roomId) => client.getCrypto()!.isEncryptionEnabledInRoom(roomId), roomId),
            )
            .toBe(true);

        await openGifsTab(page, app);
        await page
            .getByRole("region", { name: "GIFs" })
            .getByRole("button", { name: "Bounce 1 GIF by Telement" })
            .click();
        await expect(page.locator(".mx_RoomView_MessageList").getByRole("img", { name: "GIF" })).toBeVisible();
        // The GIF shows while its message is still being sent, before the message joins the room's timeline
        await expect
            .poll(() =>
                app.client.evaluate(
                    (client, roomId) =>
                        client
                            .getRoom(roomId)!
                            .getLiveTimeline()
                            .getEvents()
                            .some((event) => event.getType() === "m.room.message"),
                    roomId,
                ),
            )
            .toBe(true);

        const content = await lastMessageContent(app, roomId);
        expect(content.file).toMatchObject({ url: expect.stringMatching(/^mxc:\/\//), key: expect.anything() });
        expect(content.url).toBeUndefined();
        await expect
            .poll(() =>
                app.client.evaluate(
                    (client) => client.getAccountData("dev.hloth.telement.saved_gifs" as never)?.getContent().gifs,
                ),
            )
            .toEqual([expect.objectContaining({ url: expect.stringMatching(/^mxc:\/\//), body: "GIF" })]);
        const [saved] = await app.client.evaluate(
            (client) => client.getAccountData("dev.hloth.telement.saved_gifs" as never)!.getContent().gifs,
        );
        expect(saved.url).not.toBe(content.file?.url);
    });

    test("says when GIPHY has had too many searches", async ({ page, app, user }) => {
        await routeGiphy(page, { status: 429 });
        const roomId = await app.client.createRoom({ name: "Busy GIFs" });
        await app.viewRoomById(roomId);

        await openGifsTab(page, app);

        await expect(
            page
                .getByRole("region", { name: "GIFs" })
                .getByText("Too many GIF searches right now. Try again in a few minutes."),
        ).toBeVisible();
    });
});
