/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import React from "react";
import { composeStories } from "@storybook/react-vite";
import { userEvent } from "vitest/browser";
import { render, screen, waitFor } from "@test-utils";
import { describe, expect, it, vi } from "vitest";
// The layout assertions need the real spacing tokens and Telement's
import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "@vector-im/compound-web/dist/style.css";
import "../../tokens.css";

import * as stories from "./ProfileHeaderView.stories";
import { ProfileHeaderView, type ProfileHeaderViewActions, type ProfileHeaderViewSnapshot } from "./ProfileHeaderView";
import { BaseViewModel } from "../../../core/viewmodel/BaseViewModel";
import { SettingsStoryCard } from "../SettingsStoryCard";

const { Default, Editing, EditingWithError, NameNotEditable, LongNames } = composeStories(stories);

/** A view model that edits and saves the name as the app's does, the save resolving or rejecting as the test asks. */
class TestProfileHeaderViewModel
    extends BaseViewModel<ProfileHeaderViewSnapshot, object>
    implements ProfileHeaderViewActions
{
    public saveFails = false;

    public constructor(snapshot: Partial<ProfileHeaderViewSnapshot> = {}) {
        super(
            {},
            {
                displayName: "Nora",
                userId: "@nora:studio.example",
                userIdLabel: "Username",
                canEditName: true,
                editingName: false,
                draftName: "",
                savingName: false,
                nameLabel: "Display name",
                savingLabel: "Updating…",
                ...snapshot,
            },
        );
    }

    public editName = vi.fn((): void => {
        this.snapshot.merge({ editingName: true, draftName: this.snapshot.current.displayName, nameError: undefined });
    });

    public setDraftName = vi.fn((draftName: string): void => {
        this.snapshot.merge({ draftName });
    });

    public cancelNameEdit = vi.fn((): void => {
        this.snapshot.merge({ editingName: false, draftName: "", nameError: undefined });
    });

    public saveName = vi.fn(async (): Promise<void> => {
        this.snapshot.merge({ savingName: true, nameError: undefined });
        await Promise.resolve();
        if (this.saveFails) {
            this.snapshot.merge({ savingName: false, nameError: "Unable to set display name" });
            throw new Error("refused");
        }
        const { draftName } = this.snapshot.current;
        this.snapshot.merge({ savingName: false, editingName: false, displayName: draftName, draftName: "" });
    });
}

/** What a color token resolves to in the document. */
function tokenColor(token: string): string {
    const probe = document.createElement("div");
    probe.style.color = `var(${token})`;
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
}

const box = (element: Element): DOMRect => element.getBoundingClientRect();
const middle = (rect: DOMRect): number => (rect.top + rect.bottom) / 2;
const card = (): DOMRect => box(screen.getByTestId("card"));
const photo = (): HTMLElement => screen.getByTestId("photo");
const editButton = (): HTMLElement => screen.getByRole("button", { name: "Edit name" });
const field = (): HTMLInputElement => screen.getByRole("textbox", { name: "Display name" });

/** The header on a settings card, with a 64px photo and a 28px button after the username, as the app lays it out. */
function renderHeader(vm: TestProfileHeaderViewModel, onDialogKeyDown = vi.fn(), dir = "ltr"): void {
    render(
        <div dir={dir} onKeyDown={onDialogKeyDown}>
            <SettingsStoryCard>
                <ProfileHeaderView
                    vm={vm}
                    avatar={<div data-testid="photo" style={{ width: 64, height: 64, borderRadius: "50%" }} />}
                    userIdButton={
                        <button type="button" data-testid="copy" style={{ width: 28, height: 28 }}>
                            Copy
                        </button>
                    }
                />
            </SettingsStoryCard>
        </div>,
    );
}

describe("ProfileHeaderView", () => {
    it("shows the name and the username, and a pencil that turns the name into a field", async () => {
        const vm = new TestProfileHeaderViewModel();
        renderHeader(vm);

        expect(screen.getByText("Nora")).toBeInTheDocument();
        expect(screen.getByRole("group", { name: "Username" })).toHaveTextContent("@nora:studio.exampleCopy");
        expect(screen.queryByRole("textbox")).toBeNull();

        await userEvent.click(editButton());

        expect(vm.editName).toHaveBeenCalledTimes(1);
        expect(field()).toHaveValue("Nora");
        expect(screen.queryByText("Nora", { selector: "p" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Edit name" })).toBeNull();
        expect(screen.getByText("@nora:studio.example")).toBeInTheDocument();
    });

    it("names the setting the pencil opens by the field's label, hidden just before it", () => {
        renderHeader(new TestProfileHeaderViewModel());
        const label = screen.getByText("Display name");

        expect(label.nextElementSibling).toBe(editButton());
        expect([box(label).width, box(label).height]).toEqual([1, 1]);
        expect(box(screen.getByText("Nora")).right).toBeLessThanOrEqual(box(editButton()).left - 16);
    });

    it("has no pencil when the name can't be changed", () => {
        render(<NameNotEditable />);

        expect(screen.getByText("Nora")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Edit name" })).toBeNull();
    });

    it("draws the name in 20px semibold and the username in 13px secondary text 2px under it, centered on the photo", () => {
        renderHeader(new TestProfileHeaderViewModel());
        const name = screen.getByText("Nora");
        const username = screen.getByText("@nora:studio.example");
        const nameStyle = getComputedStyle(name);
        const usernameStyle = getComputedStyle(username);

        expect([nameStyle.fontSize, nameStyle.fontWeight, nameStyle.lineHeight, nameStyle.color]).toEqual([
            "20px",
            "600",
            "25px",
            tokenColor("--cpd-color-text-primary"),
        ]);
        expect([usernameStyle.fontSize, usernameStyle.fontWeight, usernameStyle.color]).toEqual([
            "13px",
            "400",
            tokenColor("--cpd-color-text-secondary"),
        ]);
        expect(box(username).top - box(name).bottom).toBe(2);
        expect(Math.abs((box(name).top + box(username).bottom) / 2 - middle(box(photo())))).toBeLessThanOrEqual(0.5);
    });

    it("puts the 64px photo on the card's content edge, the name 16px after it, and the pencil's 36px box on the end edge", () => {
        renderHeader(new TestProfileHeaderViewModel());
        const pencil = box(editButton());
        const icon = box(editButton().querySelector("svg")!);

        expect([box(photo()).width, box(photo()).height]).toEqual([64, 64]);
        expect(box(photo()).left - card().left).toBe(16);
        expect(box(screen.getByText("Nora")).left - box(photo()).right).toBe(16);
        expect([pencil.width, pencil.height, icon.width, icon.height]).toEqual([36, 36, 20, 20]);
        expect(card().right - pencil.right).toBe(16);
        expect(middle(pencil)).toBe(middle(box(photo())));
    });

    it("mirrors right to left", () => {
        renderHeader(new TestProfileHeaderViewModel(), vi.fn(), "rtl");

        expect(card().right - box(photo()).right).toBe(16);
        expect(box(photo()).left - box(screen.getByText("Nora")).right).toBe(16);
        expect(box(editButton()).left - card().left).toBe(16);
    });

    it("keeps the copy button 4px after the username, centered on its line, which it makes no taller", () => {
        renderHeader(new TestProfileHeaderViewModel());
        const username = screen.getByText("@nora:studio.example");
        const line = box(username.parentElement!);
        const copy = box(screen.getByTestId("copy"));

        expect(copy.left - box(username).right).toBe(4);
        expect(line.height).toBe(parseFloat(getComputedStyle(username).lineHeight));
        expect(middle(copy)).toBe(middle(line));
    });

    it("puts what it holds, such as the status, 16px under the username", () => {
        render(
            <SettingsStoryCard>
                <ProfileHeaderView vm={new TestProfileHeaderViewModel()} avatar={<div />}>
                    <div data-testid="status">What's your status?</div>
                </ProfileHeaderView>
            </SettingsStoryCard>,
        );

        expect(
            box(screen.getByTestId("status")).top - box(screen.getByRole("group", { name: "Username" })).bottom,
        ).toBe(16);
    });

    it("cuts a long name short on its line and breaks a long username within the card", () => {
        render(<LongNames />);
        const name = screen.getByText(/^Nora Lindqvist/);
        const username = screen.getByText(/^@nora\.lindqvist/);
        const pencil = box(screen.getByRole("button", { name: "Edit name" }));

        expect(box(name).height).toBe(25);
        expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
        expect(getComputedStyle(name).textOverflow).toBe("ellipsis");
        expect(box(name).right).toBeLessThanOrEqual(pencil.left - 16);
        expect(box(username).right).toBeLessThanOrEqual(pencil.left - 16);
    });

    describe("while the name is a field", () => {
        it("focuses the field with the caret after the name", async () => {
            renderHeader(new TestProfileHeaderViewModel());

            await userEvent.click(editButton());

            expect(field()).toHaveFocus();
            expect([field().selectionStart, field().selectionEnd]).toEqual([4, 4]);
        });

        it("closes on Escape, keeping the dialog open, and gives the focus back to the pencil", async () => {
            const vm = new TestProfileHeaderViewModel();
            const onDialogKeyDown = vi.fn();
            renderHeader(vm, onDialogKeyDown);
            await userEvent.click(editButton());
            await userEvent.keyboard(" Lindqvist");
            expect(vm.setDraftName).toHaveBeenLastCalledWith("Nora Lindqvist");

            await userEvent.keyboard("{Escape}");

            expect(vm.cancelNameEdit).toHaveBeenCalledTimes(1);
            expect(onDialogKeyDown).not.toHaveBeenCalledWith(expect.objectContaining({ key: "Escape" }));
            expect(screen.getByText("Nora")).toBeInTheDocument();
            expect(editButton()).toHaveFocus();
        });

        it("closes with its Cancel button, giving the focus back to the pencil", async () => {
            const vm = new TestProfileHeaderViewModel();
            renderHeader(vm);
            await userEvent.click(editButton());
            await userEvent.keyboard("a");

            await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

            expect(vm.cancelNameEdit).toHaveBeenCalled();
            expect(vm.saveName).not.toHaveBeenCalled();
            expect(editButton()).toHaveFocus();
        });

        it("saves on Enter, then shows the new name and gives the focus back to the pencil", async () => {
            const vm = new TestProfileHeaderViewModel();
            renderHeader(vm);
            await userEvent.click(editButton());
            await userEvent.keyboard(" Lindqvist{Enter}");

            expect(vm.saveName).toHaveBeenCalledTimes(1);
            await waitFor(() => expect(screen.getByText("Nora Lindqvist")).toBeInTheDocument());
            expect(screen.queryByRole("textbox")).toBeNull();
            expect(editButton()).toHaveFocus();
        });

        it("closes on Enter when the name is unchanged, without saving", async () => {
            const vm = new TestProfileHeaderViewModel();
            renderHeader(vm);
            await userEvent.click(editButton());

            await userEvent.keyboard("{Enter}");

            expect(vm.saveName).not.toHaveBeenCalled();
            expect(vm.cancelNameEdit).toHaveBeenCalledTimes(1);
            expect(editButton()).toHaveFocus();
        });

        it("stays open with the error and the focus in it when the name can't be saved", async () => {
            const vm = new TestProfileHeaderViewModel();
            vm.saveFails = true;
            renderHeader(vm);
            await userEvent.click(editButton());
            await userEvent.keyboard("!{Enter}");

            expect(await screen.findByText("Unable to set display name")).toBeInTheDocument();
            expect(field()).toHaveValue("Nora!");
            await waitFor(() => expect(field()).toHaveFocus());
        });

        it("closes when the focus leaves it unchanged, without taking the focus back", async () => {
            const vm = new TestProfileHeaderViewModel();
            render(
                <>
                    <SettingsStoryCard>
                        <ProfileHeaderView vm={vm} avatar={<div />} />
                    </SettingsStoryCard>
                    <button type="button">Elsewhere</button>
                </>,
            );
            await userEvent.click(editButton());

            await userEvent.click(screen.getByRole("button", { name: "Elsewhere" }));

            expect(vm.cancelNameEdit).toHaveBeenCalledTimes(1);
            expect(screen.getByRole("button", { name: "Elsewhere" })).toHaveFocus();
        });

        it("stays open when the focus leaves it with a new name in it", async () => {
            const vm = new TestProfileHeaderViewModel();
            render(
                <>
                    <SettingsStoryCard>
                        <ProfileHeaderView vm={vm} avatar={<div />} />
                    </SettingsStoryCard>
                    <button type="button">Elsewhere</button>
                </>,
            );
            await userEvent.click(editButton());
            await userEvent.keyboard("!");

            await userEvent.click(screen.getByRole("button", { name: "Elsewhere" }));

            expect(vm.cancelNameEdit).not.toHaveBeenCalled();
            expect(field()).toHaveValue("Nora!");
        });

        // The app's field spec (36px, its label on its border) comes from the app's stylesheets, where the field and the
        // username are measured centered on the photo (SettingsGroups.test.browser.ts)
        it("keeps the username 4px under the field, and grows downwards with an error under the field", () => {
            const { rerender } = render(<Editing />);
            const input = box(field());

            expect(box(screen.getByText("@nora:studio.example")).top - input.bottom).toBe(4);

            rerender(<EditingWithError />);

            expect(screen.getByText("Unable to set display name")).toBeInTheDocument();
            expect(box(field()).top).toBe(input.top);
            expect(box(screen.getByText("@nora:studio.example")).top).toBeGreaterThan(
                box(screen.getByText("Unable to set display name")).bottom,
            );
        });
    });

    it("renders its stories", () => {
        render(<Default />);
        expect(screen.getByRole("button", { name: "Edit name" })).toBeInTheDocument();
    });
});
