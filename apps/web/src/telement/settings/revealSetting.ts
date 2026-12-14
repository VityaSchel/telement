/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { prefersReducedMotion } from "../media/prefersReducedMotion";

/** The cards of settings groups (settingsGroupCard in _common.pcss). */
const CARD = [
    ".mx_SettingsSubsection_content",
    ".mx_SettingsFieldset_content",
    ".mx_SettingsSection_content",
    ".mx_SettingsSection_subSections",
].join(", ");

/** The groups, whose label is above their card. */
const GROUP = ".mx_SettingsSubsection, .mx_SettingsFieldset, .mx_SettingsSection";

const FOCUSABLE = "button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea, [tabindex]";

/** The class that fills the row search found (_SettingsSearch.pcss). */
export const FOUND_CLASS = "mx_SettingsSearch_found";

/** How long the found row keeps its fill. */
export const FOUND_DURATION_MS = 2000;

/** How long to wait for the tab to show the setting, as some tabs load what they show. */
const WAIT_MS = 3000;
const POLL_MS = 100;

function textOf(element: Element): string {
    return (element.textContent ?? "").replace(/\s+/g, " ").trim();
}

function isShown(element: Element): boolean {
    return element.getClientRects().length > 0;
}

/**
 * The innermost element under `scope` whose whole text is `text`, preferring one that is shown: a section's heading
 * hidden behind its first group's label still names it.
 */
function findByText(scope: Element, text: string): HTMLElement | undefined {
    const matches = [...scope.querySelectorAll<HTMLElement>("*")].filter(
        (element) => textOf(element) === text && ![...element.children].some((child) => textOf(child) === text),
    );
    return matches.find(isShown) ?? matches[0];
}

function isCard(element: Element): boolean {
    return element.matches(CARD) || (element.tagName === "FORM" && !!element.parentElement?.matches(CARD));
}

/** Whether a section's content holds groups with cards of their own, and so is drawn without one (_SettingsSection.pcss). */
function holdsGroups(element: Element): boolean {
    return element.matches(".mx_SettingsSection_subSections") && !!element.querySelector(`${GROUP}, .mx_BetaCard`);
}

/** The card of a group, its first one. A group without content, such as the FAQ, has its description on the card. */
function cardOf(group: Element): HTMLElement | undefined {
    const cards = [...group.querySelectorAll<HTMLElement>(`${CARD}, .mx_SettingsSubsection_description`)];
    return cards.find((card) => !holdsGroups(card));
}

/** The row of a card that holds `element`: a settings row, or what the card lists as one of its items. */
function rowOf(element: HTMLElement, scope: Element): HTMLElement {
    const settingsRow = element.closest<HTMLElement>("[data-settings-row]");
    if (settingsRow && scope.contains(settingsRow)) return settingsRow;

    let row = element;
    while (row.parentElement && row.parentElement !== scope && !isCard(row.parentElement)) row = row.parentElement;
    return row;
}

/** Where the setting is shown in the tab panel: its row, or the card of a group found by its label alone. */
export function findSetting(panel: Element, group?: string, label?: string): HTMLElement | undefined {
    const heading = group ? findByText(panel, group) : undefined;
    const scope = heading?.closest(GROUP) ?? panel;

    if (!label) return scope === panel ? undefined : cardOf(scope);

    const text = findByText(scope, label) ?? (scope === panel ? undefined : findByText(panel, label));
    return text ? rowOf(text, scope.contains(text) ? scope : panel) : undefined;
}

/**
 * The control of a setting found by its label: the row itself when it is one, or the first control after the label in
 * the row, such as the pencil after the account's hidden "Display name", or else the row's first.
 */
function controlOf(row: HTMLElement, label?: string): HTMLElement | null {
    if (row.matches(FOCUSABLE)) return row;
    const controls = [...row.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const text = label ? findByText(row, label) : undefined;
    const following = text
        ? controls.find((control) => text.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING)
        : undefined;
    return following ?? controls[0] ?? null;
}

/**
 * Fills the row with a tint of the accent for {@link FOUND_DURATION_MS}, flashing it unless the user prefers reduced
 * motion. The fill reaches 4px from the card's sides, as a settings row's hover fill does, and is at least a row tall.
 * @returns a function that takes the fill off at once
 */
function flash(row: HTMLElement): () => void {
    // Taking the class off before the row is measured, which lays it out, restarts the flash of a row found again
    row.classList.remove(FOUND_CLASS);
    const card = row.matches(CARD) ? row : row.closest(CARD);
    const box = row.getBoundingClientRect();
    if (card && card !== row) {
        const cardBox = card.getBoundingClientRect();
        row.style.setProperty("--mx-settings-found-start", `${box.left - cardBox.left}px`);
        row.style.setProperty("--mx-settings-found-end", `${cardBox.right - box.right}px`);
    }
    row.classList.add(FOUND_CLASS);

    const unflash = (): void => {
        window.clearTimeout(timer);
        row.classList.remove(FOUND_CLASS);
        for (const property of ["start", "end"]) row.style.removeProperty(`--mx-settings-found-${property}`);
    };
    const timer = window.setTimeout(unflash, FOUND_DURATION_MS);
    return unflash;
}

/**
 * Shows a setting search found, once its tab is open: scrolls its row into the middle of the tab, flashes it and puts
 * the keyboard focus on its control. Waits for the tab to render it, as some tabs load first.
 * @returns a function that stops waiting and takes the fill off
 */
export function revealSetting(tabId: string, group?: string, label?: string): () => void {
    // A tab found by its name only opens
    if (!group && !label) return () => {};

    const started = Date.now();
    let timer: number | undefined;
    let unflash: (() => void) | undefined;

    const attempt = (): void => {
        const panel = document.getElementById(`mx_tabpanel_${tabId}`);
        const row = panel ? findSetting(panel, group, label) : undefined;
        if (!row) {
            if (Date.now() - started < WAIT_MS) timer = window.setTimeout(attempt, POLL_MS);
            return;
        }

        row.scrollIntoView?.({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
        unflash = flash(row);
        controlOf(row, label)?.focus({ preventScroll: true });
    };

    attempt();
    return () => {
        window.clearTimeout(timer);
        unflash?.();
    };
}
