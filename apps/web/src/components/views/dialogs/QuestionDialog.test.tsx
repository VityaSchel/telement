/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { render, screen } from "test-utils-rtl";
import { describe, expect, it, vi } from "vitest";

import QuestionDialog from "./QuestionDialog";

describe("QuestionDialog", () => {
    it("is named by its own title, not by the title of a dialog under it", () => {
        render(
            <>
                <div role="dialog" aria-labelledby="mx_BaseDialog_title">
                    <h1 id="mx_BaseDialog_title">Settings</h1>
                </div>
                <QuestionDialog title="Delete the pack?" onFinished={vi.fn()} />
            </>,
        );

        expect(screen.getByRole("dialog", { name: "Delete the pack?" })).toHaveClass("mx_QuestionDialog");
    });

    it("keeps the name of its title element without a title", () => {
        render(<QuestionDialog onFinished={vi.fn()} />);

        expect(screen.getByRole("dialog")).toHaveAttribute("aria-labelledby", "mx_BaseDialog_title");
    });
});
