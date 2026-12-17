/*
Copyright 2026 Element Creations Ltd.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { vi, describe, it, expect, beforeEach, beforeAll } from "vitest";
import { waitFor } from "@testing-library/dom";
import fetchMock from "@fetch-mock/vitest";

import guideHtml from "./index.html?raw";

vi.mock("../getconfig.ts", () => ({
    getVectorConfig: vi.fn().mockResolvedValue({ default_server_name: "server_name" }),
}));

describe("mobile guide", () => {
    beforeAll(async () => {
        const page = new DOMParser().parseFromString(guideHtml, "text/html");
        document.head.innerHTML = page.head.innerHTML;
        document.body.innerHTML = page.body.innerHTML;

        fetchMock.get("https://server_name/.well-known/matrix/client", {
            "m.homeserver": {
                base_url: "https://server/",
            },
        });
        await import("./index.ts");
    });

    beforeEach(async () => {
        sessionStorage.clear();
    });

    it("should set skip_mobile_redirect in sessionStorage", async () => {
        expect(sessionStorage.getItem("skip_mobile_redirect")).toBeFalsy();
        const button = document.getElementById("back_to_element_button")!;
        await waitFor(() => expect(button.onclick).toBeTruthy());
        button.click();
        expect(sessionStorage.getItem("skip_mobile_redirect")).toBe("true");
    });

    it("offers Element X, which signs in to the configured server", async () => {
        const signIn = document.getElementById("deep_link_button") as HTMLAnchorElement;
        await waitFor(() => expect(document.getElementById("step2_container")!.style.display).toBe("block"));

        expect(document.getElementById("header_title")!.textContent).toBe("Join server_name with a Matrix client");
        expect(document.getElementById("step1_heading")!.textContent).toBe("Download Element X");
        expect(signIn.href).toBe("https://mobile.element.io/element?account_provider=server_name");
        expect(document.querySelector('meta[name="apple-itunes-app"]')!.getAttribute("content")).toBe(
            "app-id=id1631335820",
        );
        expect(
            [...document.querySelectorAll<HTMLAnchorElement>(".mx_StoreLinks a, #f_droid_link")].map((a) => a.href),
        ).toEqual([
            "https://apps.apple.com/app/element-x-secure-chat-call/id1631335820",
            "https://play.google.com/store/apps/details?id=io.element.android.x",
            "https://f-droid.org/packages/io.element.android.x",
        ]);
    });
});
