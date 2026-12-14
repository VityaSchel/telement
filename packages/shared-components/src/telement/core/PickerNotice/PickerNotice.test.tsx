/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import userEvent from "@testing-library/user-event";
import { render, screen } from "@test-utils";
import { describe, expect, it, vi } from "vitest";
import { LockOffIcon } from "@vector-im/compound-design-tokens/assets/web/icons";

import { PickerNotice } from "./PickerNotice";

describe("PickerNotice", () => {
    it("says its text as a note, and dismisses it with its button", async () => {
        const onDismiss = vi.fn();
        render(<PickerNotice Icon={LockOffIcon} text="Stickers aren't encrypted." onDismiss={onDismiss} />);

        expect(screen.getByRole("note")).toHaveTextContent("Stickers aren't encrypted.");
        await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
        expect(onDismiss).toHaveBeenCalled();
    });
});
