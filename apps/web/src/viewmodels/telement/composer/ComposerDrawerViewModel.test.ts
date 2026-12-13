/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, describe, expect, it, vi } from "vitest";

import {
    ComposerDrawerTab,
    ComposerDrawerViewModel,
    type ComposerDrawerViewModelProps,
} from "./ComposerDrawerViewModel";

describe("ComposerDrawerViewModel", () => {
    const viewModels: ComposerDrawerViewModel[] = [];
    const createVm = (props?: ComposerDrawerViewModelProps): ComposerDrawerViewModel => {
        const vm = new ComposerDrawerViewModel(props);
        viewModels.push(vm);
        return vm;
    };

    afterEach(() => {
        // Leave the remembered tab where every test expects to start
        viewModels.splice(0).forEach((vm) => {
            vm.onTabSelected(ComposerDrawerTab.Emoji);
            vm.dispose();
        });
    });

    it("offers Emoji and Stickers tabs, whatever the room and its widgets, opening on Emoji", () => {
        expect(createVm().getSnapshot()).toEqual({
            tabs: [
                { id: ComposerDrawerTab.Emoji, label: "Emoji" },
                { id: ComposerDrawerTab.Stickers, label: "Stickers" },
            ],
            activeTab: ComposerDrawerTab.Emoji,
            canDock: false,
        });
    });

    it("offers to dock where it can be docked, and docks", () => {
        const onDock = vi.fn();
        const vm = createVm({ onDock });

        expect(vm.getSnapshot().canDock).toBe(true);
        vm.dock();
        expect(onDock).toHaveBeenCalled();
    });

    it("switches tabs and reopens on the tab used last", () => {
        const vm = createVm();

        vm.onTabSelected(ComposerDrawerTab.Stickers);

        expect(vm.getSnapshot().activeTab).toBe(ComposerDrawerTab.Stickers);
        expect(createVm().getSnapshot().activeTab).toBe(ComposerDrawerTab.Stickers);
    });

    it("ignores tabs it doesn't offer, such as GIFs without a GIPHY key", () => {
        const vm = createVm();

        vm.onTabSelected("gifs");
        vm.onTabSelected("videos");

        expect(vm.getSnapshot().activeTab).toBe(ComposerDrawerTab.Emoji);
    });

    it("offers a GIFs tab after Stickers where GIF search has a key, and reopens on it", () => {
        const vm = createVm({ showGifs: true });

        expect(vm.getSnapshot().tabs).toEqual([
            { id: ComposerDrawerTab.Emoji, label: "Emoji" },
            { id: ComposerDrawerTab.Stickers, label: "Stickers" },
            { id: ComposerDrawerTab.Gifs, label: "GIFs" },
        ]);
        vm.onTabSelected(ComposerDrawerTab.Gifs);

        expect(vm.getSnapshot().activeTab).toBe(ComposerDrawerTab.Gifs);
        expect(createVm({ showGifs: true }).getSnapshot().activeTab).toBe(ComposerDrawerTab.Gifs);
        // A drawer without the tab opens on Emoji instead
        expect(createVm().getSnapshot().activeTab).toBe(ComposerDrawerTab.Emoji);
    });
});
