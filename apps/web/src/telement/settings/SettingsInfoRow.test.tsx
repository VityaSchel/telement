/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import { copyPlainTextToClipboard } from "@element-hq/element-web-shared-utils";

import { SettingsInfoRow } from "./SettingsInfoRow";

vi.mock("@element-hq/element-web-shared-utils", async () => ({
    ...(await vi.importActual("@element-hq/element-web-shared-utils")),
    copyPlainTextToClipboard: vi.fn().mockResolvedValue(true),
}));

describe("SettingsInfoRow", () => {
    it("shows the label at the row's start and the value at its end, without a button", () => {
        const { container } = render(<SettingsInfoRow label="Room version" value="12" />);
        const row = container.firstElementChild!;

        expect(row).toHaveClass("mx_SettingsInfoRow");
        expect(row).not.toHaveClass("mx_SettingsInfoRow_copyable");
        expect([...row.children].map((part) => [part.className, part.textContent])).toEqual([
            ["mx_SettingsInfoRow_label", "Room version"],
            ["mx_SettingsInfoRow_end", "12"],
        ]);
        expect(screen.getByText("12")).toHaveClass("mx_SettingsInfoRow_value");
        expect(screen.queryByRole("button")).toBeNull();
    });

    it("ends a copyable value with a copy button that copies all of it", async () => {
        const { container } = render(<SettingsInfoRow label="Internal room ID" value="!room:example.org" copyable />);

        expect(container.firstElementChild).toHaveClass("mx_SettingsInfoRow_copyable");
        const end = container.querySelector(".mx_SettingsInfoRow_end")!;
        expect(end.firstElementChild).toHaveTextContent("!room:example.org");
        const copy = screen.getByRole("button", { name: "Copy" });
        expect(end.lastElementChild).toBe(copy);
        await userEvent.click(copy);
        expect(copyPlainTextToClipboard).toHaveBeenCalledWith("!room:example.org");
    });

    it("shows the whole of a copyable value in a tooltip, as the row may cut it short", async () => {
        render(<SettingsInfoRow label="Internal room ID" value="!room:example.org" copyable />);

        await userEvent.hover(screen.getByText("!room:example.org"));
        await expect(screen.findByRole("tooltip")).resolves.toHaveTextContent("!room:example.org");
    });
});
