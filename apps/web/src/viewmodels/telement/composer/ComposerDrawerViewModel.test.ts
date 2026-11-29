/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { describe, expect, it } from "vitest";

import { ComposerDrawerViewModel } from "./ComposerDrawerViewModel";

describe("ComposerDrawerViewModel", () => {
    it("offers only the Emoji tab, whatever the room and its widgets", () => {
        const vm = new ComposerDrawerViewModel();

        expect(vm.getSnapshot()).toEqual({ tabs: [{ id: "emoji", label: "Emoji" }], activeTab: "emoji" });
        vm.dispose();
    });
});
