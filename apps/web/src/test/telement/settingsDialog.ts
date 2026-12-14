/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

interface SettingsPanelOptions {
    dir?: "ltr" | "rtl";
    /** The tab's id, which TabbedView ids its panel by: `mx_tabpanel_${tabId}` */
    tabId?: string;
}

/**
 * Renders `tab`, a tab's own markup, in the user settings dialog's tab panel, as BaseDialog and TabbedView lay it out,
 * in a container of the theme.
 * @returns The theme's container, where its colors resolve.
 */
export function renderSettingsPanel(
    theme: string,
    tab: string,
    { dir = "ltr", tabId }: SettingsPanelOptions = {},
): HTMLElement {
    document.body.innerHTML = `
        <div class="${theme}" dir="${dir}" style="--emoji-font-family: ''; font-family: Inter">
            <div class="mx_Dialog" style="width: 932px; height: 680px; box-sizing: border-box">
                <div class="mx_UserSettingsDialog" role="dialog">
                    <div class="mx_SettingsDialog_content">
                        <div class="mx_TabbedView mx_TabbedView_tabsOnLeft">
                            <ul class="mx_TabbedView_tabLabels" role="tablist">
                                <li class="mx_AccessibleButton mx_TabbedView_tabLabel mx_TabbedView_tabLabel_active" role="tab">
                                    <span class="mx_TabbedView_tabLabel_text">Account</span>
                                </li>
                            </ul>
                            <div class="mx_TabbedView_tabPanel" role="tabpanel"${tabId ? ` id="mx_tabpanel_${tabId}"` : ""}>
                                <div class="mx_AutoHideScrollbar mx_TabbedView_tabPanelContent">
                                    ${tab}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;
    return document.querySelector<HTMLElement>(`.${theme}`)!;
}

/** The element matching `selector`, failing the test when there is none. */
export function get(selector: string): HTMLElement {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`nothing matches ${selector}`);
    return element;
}

/** The box of the element matching `selector`. */
export function box(selector: string): DOMRect {
    return get(selector).getBoundingClientRect();
}
