/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "test-utils-rtl";
import { flushPromises } from "test-utils";
import userEvent from "@testing-library/user-event";

import SpellCheckLanguages from "./SpellCheckSettings";
import PlatformPeg from "../../../PlatformPeg";
import type BasePlatform from "../../../BasePlatform";
import { hasModuleClass } from "../../../test/telement/moduleClass";

describe("<SpellCheckLanguages />", () => {
    beforeEach(() => {
        PlatformPeg.set({
            getAvailableSpellCheckLanguages: vi.fn().mockResolvedValue(["en-GB", "de"]),
            supportsSetting: vi.fn(),
        } as unknown as BasePlatform);
    });

    async function renderLanguages(languages: string[], onLanguagesChange = vi.fn()): Promise<HTMLElement> {
        const { container } = render(
            <SpellCheckLanguages languages={languages} onLanguagesChange={onLanguagesChange} />,
        );
        await act(flushPromises);
        return container;
    }

    it("lists the languages as rows one under another, each with Remove as red text at its end", async () => {
        const container = await renderLanguages(["en-GB", "de"]);
        const list = container.querySelector(".mx_ExistingSpellCheckLanguages")!;

        expect(list.nextElementSibling!.tagName).toBe("FORM");
        const rows = [...list.children];
        expect(rows.map((row) => row.firstElementChild!.textContent)).toEqual(["UK English", "German"]);
        const remove = within(rows[0] as HTMLElement).getByRole("button", { name: "Remove" });
        expect(rows[0].lastElementChild).toContainElement(remove);
        expect(hasModuleClass(remove, "destructive")).toBe(true);
        expect(remove).toHaveAccessibleDescription("UK English");
    });

    it("removes the language whose Remove is chosen", async () => {
        const onLanguagesChange = vi.fn();
        await renderLanguages(["en-GB", "de"], onLanguagesChange);

        await userEvent.click(screen.getAllByRole("button", { name: "Remove" })[1]);

        expect(onLanguagesChange).toHaveBeenCalledWith(["en-GB"]);
    });

    it("leaves out the list without languages, the form alone", async () => {
        const container = await renderLanguages([]);

        expect(container.querySelector(".mx_ExistingSpellCheckLanguages")).toBeNull();
        expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    });
});
