/*
Copyright 2024 New Vector Ltd.
Copyright 2023 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import { stubClient } from "test-utils";
import { renderToStaticMarkup } from "react-dom/server";
import TakePhotoIcon from "@vector-im/compound-design-tokens/assets/web/icons/take-photo";

import AvatarSetting from "./AvatarSetting";

// The camera the edit badge should hold, rendered on its own to compare its drawing
const CAMERA = renderToStaticMarkup(<TakePhotoIcon />);

const BASE64_GIF = "R0lGODlhAQABAAAAACw=";
const AVATAR_FILE = new File([Uint8Array.from(atob(BASE64_GIF), (c) => c.charCodeAt(0))], "avatar.gif", {
    type: "image/gif",
});
const GENERIC_FILE = new File([Uint8Array.from(atob(BASE64_GIF), (c) => c.charCodeAt(0))], "not-avatar.doc", {
    type: "application/msword",
});

describe("<AvatarSetting />", () => {
    beforeEach(() => {
        stubClient();
    });

    it("renders avatar with specified accessible name", async () => {
        const { getByRole } = render(
            <AvatarSetting
                placeholderId="blee"
                placeholderName="boo"
                avatarAccessibleName="Avatar of Peter Fox"
                avatar="mxc://example.org/my-avatar"
            />,
        );

        const avatarButton = getByRole("button", { name: "Avatar of Peter Fox" });
        expect(avatarButton).toBeInTheDocument();
    });

    it("draws the avatar at 120px, or at the size it is given, such as the account header's 64px", () => {
        const { container, rerender } = render(
            <AvatarSetting placeholderId="blee" placeholderName="boo" avatarAccessibleName="Avatar of Peter Fox" />,
        );
        const avatar = (): HTMLElement => container.querySelector<HTMLElement>(".mx_BaseAvatar")!;
        expect(avatar().style.getPropertyValue("--cpd-avatar-size")).toBe("120px");

        rerender(
            <AvatarSetting
                placeholderId="blee"
                placeholderName="boo"
                avatarAccessibleName="Avatar of Peter Fox"
                size="64px"
            />,
        );
        expect(avatar().style.getPropertyValue("--cpd-avatar-size")).toBe("64px");
    });

    it("shows an mxc avatar from the first render, rather than after the letter avatar", () => {
        const sources: (string | null | undefined)[] = [];
        render(
            <React.Profiler
                id="avatar"
                onRender={() =>
                    sources.push(document.querySelector(".mx_AvatarSetting_avatar img")?.getAttribute("src"))
                }
            >
                <AvatarSetting
                    placeholderId="blee"
                    placeholderName="boo"
                    avatarAccessibleName="Avatar of Peter Fox"
                    avatar="mxc://example.org/my-avatar"
                />
            </React.Profiler>,
        );

        expect(sources[0]).toMatch(/my-avatar/);
        expect(new Set(sources).size).toBe(1);
    });

    it("renders a file as the avatar when supplied", async () => {
        render(
            <AvatarSetting
                placeholderId="blee"
                placeholderName="boo"
                avatarAccessibleName="Avatar of Peter Fox"
                avatar={AVATAR_FILE}
            />,
        );

        const avatarButton = await screen.findByRole("button", { name: "Avatar of Peter Fox" });
        const imgElement = avatarButton.querySelector("img");
        expect(imgElement).toBeInTheDocument();
        expect(imgElement).toHaveAttribute("src", "data:image/gif;base64," + BASE64_GIF);
    });

    it("calls onChange when a file is uploaded", async () => {
        const onChange = vi.fn();
        const user = userEvent.setup();

        render(
            <AvatarSetting
                placeholderId="blee"
                placeholderName="boo"
                avatar="mxc://example.org/my-avatar"
                avatarAccessibleName="Avatar of Peter Fox"
                onChange={onChange}
            />,
        );

        const fileInput = screen.getByAltText("Upload");
        await user.upload(fileInput, AVATAR_FILE);

        expect(onChange).toHaveBeenCalledWith(AVATAR_FILE);
    });

    it("should noop when selecting no file", async () => {
        const onChange = vi.fn();

        render(
            <AvatarSetting
                placeholderId="blee"
                placeholderName="boo"
                avatar="mxc://example.org/my-avatar"
                avatarAccessibleName="Avatar of Peter Fox"
                onChange={onChange}
            />,
        );

        const fileInput = screen.getByAltText("Upload");
        // Can't use userEvent.upload here as it doesn't support uploading invalid files
        fireEvent.change(fileInput, { target: { files: [] } });

        expect(onChange).not.toHaveBeenCalled();
    });

    it("should show error if user tries to use non-image file", async () => {
        const onChange = vi.fn();

        render(
            <AvatarSetting
                placeholderId="blee"
                placeholderName="boo"
                avatar="mxc://example.org/my-avatar"
                avatarAccessibleName="Avatar of Peter Fox"
                onChange={onChange}
            />,
        );

        const fileInput = screen.getByAltText("Upload");
        // Can't use userEvent.upload here as it doesn't support uploading invalid files
        fireEvent.change(fileInput, { target: { files: [GENERIC_FILE] } });

        expect(onChange).not.toHaveBeenCalled();
        await expect(screen.findByRole("heading", { name: "Upload Failed" })).resolves.toBeInTheDocument();
    });

    it("draws a 16px camera on the badge that opens the photo menu", () => {
        render(
            <AvatarSetting
                placeholderId="blee"
                placeholderName="boo"
                avatar="mxc://example.org/my-avatar"
                avatarAccessibleName="Avatar of Peter Fox"
            />,
        );

        const camera = screen.getByRole("button", { name: "Open avatar menu" }).querySelector("svg")!;
        expect(camera).toHaveAttribute("width", "16px");
        expect(camera).toHaveAttribute("height", "16px");
        expect(camera).toHaveAttribute("aria-hidden", "true");
        expect(camera.querySelector("path")!.getAttribute("d")).toBe(
            new DOMParser().parseFromString(CAMERA, "image/svg+xml").querySelector("path")!.getAttribute("d"),
        );
    });
});
