/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MatrixClient } from "matrix-js-sdk/src/matrix";

import { stubClient } from "../../../test/test-utils";
import { UPDATE_EVENT } from "../../../stores/AsyncStore";
import { OwnProfileStore } from "../../../stores/OwnProfileStore";
import { ProfileHeaderViewModel } from "./ProfileHeaderViewModel";

describe("ProfileHeaderViewModel", () => {
    let client: MatrixClient;
    let store: OwnProfileStore;
    let displayName: string | null;
    let vm: ProfileHeaderViewModel;

    function createViewModel(canSetDisplayName = true): ProfileHeaderViewModel {
        vm = new ProfileHeaderViewModel({ client, ownProfileStore: store, canSetDisplayName });
        return vm;
    }

    beforeEach(() => {
        client = stubClient();
        store = OwnProfileStore.instance;
        displayName = "Nora";
        vi.spyOn(store, "displayName", "get").mockImplementation(() => displayName);
    });

    afterEach(() => {
        vm.dispose();
        vi.restoreAllMocks();
    });

    it("shows the name the app has and the Matrix ID, with the labels of the field and the username", () => {
        expect(createViewModel().getSnapshot()).toEqual({
            displayName: "Nora",
            userId: client.getSafeUserId(),
            userIdLabel: "Username",
            canEditName: true,
            editingName: false,
            draftName: "",
            savingName: false,
            // Upstream's English: Telement's ("Display name") is registered over it as the app starts
            nameLabel: "Display Name",
            savingLabel: "Updating...",
        });
    });

    it("follows the name as it changes on this device or another", () => {
        createViewModel();

        displayName = "Nora Lindqvist";
        store.emit(UPDATE_EVENT);

        expect(vm.getSnapshot().displayName).toBe("Nora Lindqvist");
    });

    it("stops following the name once disposed", () => {
        createViewModel();
        vm.dispose();

        displayName = "Nora Lindqvist";
        store.emit(UPDATE_EVENT);

        expect(vm.getSnapshot().displayName).toBe("Nora");
    });

    it("turns the name into a field holding it, and back without saving what was typed", () => {
        createViewModel();

        vm.editName();
        expect(vm.getSnapshot()).toMatchObject({ editingName: true, draftName: "Nora" });

        vm.setDraftName("Nora L");
        expect(vm.getSnapshot().draftName).toBe("Nora L");

        vm.cancelNameEdit();
        expect(vm.getSnapshot()).toMatchObject({ editingName: false, draftName: "", displayName: "Nora" });
        expect(client.setDisplayName).not.toHaveBeenCalled();
    });

    it("keeps what is typed while the name changes elsewhere", () => {
        createViewModel();
        vm.editName();
        vm.setDraftName("Nora L");

        displayName = "Nora Lindqvist";
        store.emit(UPDATE_EVENT);

        expect(vm.getSnapshot()).toMatchObject({ draftName: "Nora L", displayName: "Nora Lindqvist" });
    });

    it("saves the name typed, then shows it at once and turns the field back into the name", async () => {
        let resolveSave = (): void => {};
        vi.mocked(client.setDisplayName).mockReturnValue(
            new Promise<{}>((resolve) => (resolveSave = () => resolve({}))),
        );
        createViewModel();
        vm.editName();
        vm.setDraftName("Nora Lindqvist");

        const saving = vm.saveName();
        expect(vm.getSnapshot().savingName).toBe(true);
        resolveSave();
        await saving;

        expect(client.setDisplayName).toHaveBeenCalledWith("Nora Lindqvist");
        expect(vm.getSnapshot()).toMatchObject({
            displayName: "Nora Lindqvist",
            editingName: false,
            draftName: "",
            savingName: false,
        });
    });

    it("shows the Matrix ID once the name is saved empty, as the store does", async () => {
        createViewModel();
        vm.editName();
        vm.setDraftName("");

        await vm.saveName();

        expect(client.setDisplayName).toHaveBeenCalledWith("");
        expect(vm.getSnapshot().displayName).toBe(client.getSafeUserId());
    });

    it("keeps the field with an error when the name can't be saved, and rejects", async () => {
        vi.mocked(client.setDisplayName).mockRejectedValue(new Error("refused"));
        createViewModel();
        vm.editName();
        vm.setDraftName("Nora Lindqvist");

        await expect(vm.saveName()).rejects.toThrow("refused");

        expect(vm.getSnapshot()).toMatchObject({
            editingName: true,
            draftName: "Nora Lindqvist",
            savingName: false,
            nameError: "Unable to set display name",
        });

        vm.editName();
        expect(vm.getSnapshot().nameError).toBeUndefined();
    });

    it("has no pencil while the homeserver doesn't let the name be changed, closing an open field", () => {
        expect(createViewModel(false).getSnapshot().canEditName).toBe(false);

        vm.setCanSetDisplayName(true);
        vm.editName();
        vm.setCanSetDisplayName(false);

        expect(vm.getSnapshot()).toMatchObject({ canEditName: false, editingName: false });
    });
});
