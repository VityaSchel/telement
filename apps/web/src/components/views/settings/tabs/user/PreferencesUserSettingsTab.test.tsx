/*
Copyright 2024 New Vector Ltd.
Copyright 2022 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { describe, it, expect, beforeEach, afterEach, onTestFinished, vi } from "vitest";
import { act, render, type RenderResult, screen, waitFor, within } from "test-utils-rtl";
import {
    flushPromises,
    getMockClientWithEventEmitter,
    mockClientMethodsServer,
    mockClientMethodsUser,
    mockPlatformPeg,
} from "test-utils";
import userEvent from "@testing-library/user-event";

import PreferencesUserSettingsTab from "./PreferencesUserSettingsTab";
import SettingsStore from "../../../../../settings/SettingsStore";
import MatrixClientBackedController from "../../../../../settings/controllers/MatrixClientBackedController";
import PlatformPeg from "../../../../../PlatformPeg";
import { getSortedLanguagesWithLabels } from "../../../../../i18n/utils";

vi.mock("../../../../../i18n/utils", { spy: true });

describe("PreferencesUserSettingsTab", () => {
    beforeEach(() => {
        mockPlatformPeg();
    });

    const renderTab = (): RenderResult => {
        return render(<PreferencesUserSettingsTab />);
    };

    it("should render", () => {
        MatrixClientBackedController.matrixClient = getMockClientWithEventEmitter({
            ...mockClientMethodsServer(),
            ...mockClientMethodsUser(),
        });
        const { asFragment } = renderTab();
        expect(asFragment()).toMatchSnapshot();
    });

    it("should reload when changing language", async () => {
        const reloadStub = vi.fn();
        PlatformPeg.get()!.reload = reloadStub;

        renderTab();
        const languageRow = await screen.findByRole("button", { name: /^Application language/ });
        expect(languageRow).toBeInTheDocument();

        await userEvent.click(languageRow);

        const germanOption = await screen.findByRole("menuitemradio", { name: "Deutsch" });
        await userEvent.click(germanOption);
        expect(reloadStub).toHaveBeenCalled();
    });

    it("finds a language by its own name and by its name in the user's language", async () => {
        // Enough for the menu to have a search pill; the tests otherwise offer three
        const codes = "ar bg cs cy da de el en eo es et fi fr ga gl he hu id it ja ko lt".split(" ");
        const name = (code: string, inLanguage: string): string =>
            new Intl.DisplayNames([inLanguage], { type: "language", style: "short" }).of(code)!;
        vi.mocked(getSortedLanguagesWithLabels).mockResolvedValueOnce(
            codes.map((value) => ({ value, label: name(value, "en"), labelInTargetLanguage: name(value, value) })),
        );
        renderTab();
        await act(flushPromises);
        const languageRow = screen.getByRole("button", { name: /^Application language/ });
        expect(languageRow).toHaveTextContent("Application languageEnglish");
        await userEvent.click(languageRow);
        const search = screen.getByRole("textbox", { name: "Search" });

        await userEvent.type(search, "german");
        expect(screen.getAllByRole("menuitemradio").map((option) => option.textContent)).toEqual(["Deutsch"]);
        await userEvent.clear(search);
        await userEvent.type(search, "cestina");
        expect(screen.getAllByRole("menuitemradio").map((option) => option.textContent)).toEqual(["čeština"]);
    });

    it("shows the language and the time zone as value rows, the label at the start and the value at the end", async () => {
        renderTab();

        const language = await screen.findByRole("button", { name: /^Application language/ });
        await waitFor(() => expect(language).toHaveTextContent("Application languageEnglish"));
        expect(screen.getByRole("button", { name: /^Set timezone/ })).toHaveTextContent(/^Set timezoneBrowser default/);
        expect(document.querySelector(".mx_Dropdown")).toBeNull();
    });

    it("puts the language's reload hint under its card, as the help of its group", async () => {
        renderTab();
        const language = await screen.findByRole("button", { name: /^Application language/ });
        const hint = screen.getByText("The app will reload after selecting another language");

        expect(hint.closest(".mx_SettingsSubsection_description")).not.toBeNull();
        expect(language.closest(".mx_SettingsSubsection_content")).not.toContainElement(hint);
    });

    it("leaves showing all rooms in Home to the Sidebar tab, where the other spaces to show are", () => {
        renderTab();

        expect(screen.queryByRole("heading", { name: "Spaces" })).not.toBeInTheDocument();
        expect(screen.queryByRole("switch", { name: "Show all rooms in Home" })).not.toBeInTheDocument();
    });

    it("should search and select a user timezone", async () => {
        renderTab();

        expect(await screen.findByText(/Browser default/)).toBeInTheDocument();
        const timezoneRow = await screen.findByRole("button", { name: /^Set timezone/ });
        await userEvent.click(timezoneRow);

        // The menu lists the browser's default first, then every time zone
        const options = screen.getAllByRole("menuitemradio");
        expect(options[0]).toHaveTextContent(/Browser default/);
        expect(options[0]).toHaveAttribute("aria-checked", "true");
        // A search pill filters them, as the dropdown did
        await userEvent.type(screen.getByRole("textbox", { name: "Search" }), "europe paris");
        expect(screen.getAllByRole("menuitemradio")).toHaveLength(1);
        await userEvent.keyboard("{Enter}");

        await waitFor(() => expect(timezoneRow).toHaveTextContent("Set timezoneEurope/Paris"));
    });

    it("should not show spell check setting if unsupported", async () => {
        PlatformPeg.get()!.supportsSpellCheckSettings = vi.fn().mockReturnValue(false);

        renderTab();
        expect(screen.queryByRole("switch", { name: "Allow spell check" })).not.toBeInTheDocument();
    });

    describe("the spell check toggle", () => {
        const toggle = (): HTMLElement => screen.getByRole("switch", { name: "Allow spell check" });

        beforeEach(() => {
            localStorage.clear();
            PlatformPeg.get()!.supportsSpellCheckSettings = vi.fn().mockReturnValue(true);
            PlatformPeg.get()!.getSpellCheckLanguages = vi.fn().mockResolvedValue(null);
        });

        it("is on from the first render, as the desktop app has it until it is turned off", async () => {
            PlatformPeg.get()!.getSpellCheckEnabled = vi.fn().mockResolvedValue(true);
            renderTab();
            expect(toggle()).toBeChecked();

            await act(flushPromises);
            expect(toggle()).toBeChecked();
        });

        it("is what the desktop app last said from the first render, then what it says", async () => {
            PlatformPeg.get()!.getSpellCheckEnabled = vi.fn().mockResolvedValue(false);
            const { unmount } = renderTab();
            await act(flushPromises);
            expect(toggle()).not.toBeChecked();
            unmount();

            let answer!: (enabled: boolean) => void;
            PlatformPeg.get()!.getSpellCheckEnabled = vi.fn(
                () => new Promise<boolean>((resolve) => (answer = resolve)),
            );
            renderTab();
            expect(toggle()).not.toBeChecked();

            await act(async () => {
                answer(true);
                await flushPromises();
            });
            expect(toggle()).toBeChecked();
        });

        it("stays as the user set it when the desktop app's answer comes after", async () => {
            let answer!: (enabled: boolean) => void;
            PlatformPeg.get()!.getSpellCheckEnabled = vi.fn(
                () => new Promise<boolean>((resolve) => (answer = resolve)),
            );
            PlatformPeg.get()!.setSpellCheckEnabled = vi.fn();
            renderTab();
            await userEvent.click(toggle());
            expect(toggle()).not.toBeChecked();

            await act(async () => {
                answer(true);
                await flushPromises();
            });
            expect(toggle()).not.toBeChecked();
        });

        it("doesn't ask a platform without one", () => {
            PlatformPeg.get()!.supportsSpellCheckSettings = vi.fn().mockReturnValue(false);
            PlatformPeg.get()!.getSpellCheckEnabled = vi.fn().mockResolvedValue(true);
            renderTab();

            expect(PlatformPeg.get()!.getSpellCheckEnabled).not.toHaveBeenCalled();
        });
    });

    it("should show the language from the first render, before the list of languages is loaded", () => {
        vi.mocked(getSortedLanguagesWithLabels).mockReturnValueOnce(new Promise(() => {}));
        renderTab();

        const row = screen.getByRole("button", { name: /^Application language/ });
        expect(row).toHaveTextContent("Application languageEnglish");
    });

    it("should enable spell check", async () => {
        const spellCheckEnableFn = vi.fn();
        PlatformPeg.get()!.supportsSpellCheckSettings = vi.fn().mockReturnValue(true);
        PlatformPeg.get()!.getSpellCheckEnabled = vi.fn().mockReturnValue(false);
        PlatformPeg.get()!.setSpellCheckEnabled = spellCheckEnableFn;

        renderTab();
        const toggle = await screen.findByRole("switch", { name: "Allow spell check" });
        expect(toggle).not.toBeDisabled();
        await waitFor(() => expect(toggle).not.toBeChecked());

        await userEvent.click(toggle);

        expect(spellCheckEnableFn).toHaveBeenCalledWith(true);
    });

    describe("groups", () => {
        const group = (heading: string): HTMLElement =>
            screen.getByRole("heading", { name: heading }).closest<HTMLElement>(".mx_SettingsSubsection")!;

        it("puts the desktop app's toggles under Start-up and window behaviour, shown when any of them can be set", () => {
            const original = SettingsStore.canSetValue;
            const canSetValue = vi
                .spyOn(SettingsStore, "canSetValue")
                .mockImplementation((setting, roomId, level) =>
                    setting === "Electron.warnBeforeExit" ? true : original(setting, roomId, level),
                );
            onTestFinished(() => canSetValue.mockRestore());
            renderTab();

            expect(
                within(group("Start-up and window behaviour")).getByRole("switch", { name: "Warn before quitting" }),
            ).toBeInTheDocument();
        });

        it("puts sending with Ctrl + Enter under Keyboard shortcuts rather than Composer", () => {
            renderTab();

            expect(
                within(group("Keyboard shortcuts")).getByRole("switch", { name: /Enter to send a message/ }),
            ).toBeInTheDocument();
            expect(within(group("Composer")).queryByRole("switch", { name: /Enter to send a message/ })).toBeNull();
        });

        it("calls the last group Advanced, and leaves privacy to the Security & privacy tab", () => {
            renderTab();

            expect(
                within(group("Advanced")).getByRole("switch", { name: /Prompt before sending invites/ }),
            ).toBeVisible();
            for (const moved of ["Presence", "Moderation and safety", "Show media in timeline", "General"]) {
                expect(screen.queryByRole("heading", { name: moved })).toBeNull();
            }
            for (const moved of ["Send read receipts", "Publish timezone on public profile"]) {
                expect(screen.queryByRole("switch", { name: moved })).toBeNull();
            }
        });
    });

    it("says under Autoplay GIFs, Autoplay video messages and Show chat effects why they are off while the system reduces motion", () => {
        const matchMedia = vi.spyOn(window, "matchMedia").mockImplementation(
            (query) =>
                ({
                    matches: query.includes("reduce"),
                    addEventListener: vi.fn(),
                    removeEventListener: vi.fn(),
                    addListener: vi.fn(),
                    removeListener: vi.fn(),
                }) as unknown as MediaQueryList,
        );
        onTestFinished(() => matchMedia.mockRestore());
        renderTab();

        for (const name of [
            "Autoplay GIFs",
            // Telement: "Autoplay video messages" in Telement's English, which tests don't load
            "Autoplay videos",
            "Show chat effects (animations when receiving e.g. confetti)",
        ]) {
            const toggle = screen.getByRole("switch", { name });
            expect(toggle).toBeDisabled();
            expect(toggle).not.toBeChecked();
            // The caption follows the label, as with Element's other disabled switches that say why
            expect(screen.getByText(name, { selector: "label" }).parentElement).toHaveTextContent(
                `${name}Off while your system is set to reduce motion.`,
            );
        }
    });

    describe("bundled url previews only", () => {
        const LABEL = "Only show bundled previews in encrypted rooms";

        beforeEach(() => {
            MatrixClientBackedController.matrixClient = getMockClientWithEventEmitter({
                ...mockClientMethodsServer(),
                ...mockClientMethodsUser(),
            });
        });

        afterEach(() => {
            vi.restoreAllMocks();
        });

        it("is offered", () => {
            renderTab();
            expect(screen.getByText(LABEL)).toBeInTheDocument();
        });

        it("sits in under previews in encrypted rooms, which sits in under previews, as each needs the one above", () => {
            renderTab();
            const depth = (label: string): number => {
                let depth = 0;
                for (let row = screen.getByLabelText(label).parentElement; row; row = row.parentElement) {
                    if (row.classList.contains("mx_UserNotifSettings_dependentToggle")) depth++;
                }
                return depth;
            };

            expect([depth("Enable previews"), depth("Enable previews in encrypted rooms"), depth(LABEL)]).toEqual([
                0, 1, 2,
            ]);
        });
    });
});
