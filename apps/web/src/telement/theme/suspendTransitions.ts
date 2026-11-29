/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** The class on the root element while the theme switches, under which nothing transitions (_ThemeSwitch.pcss). */
export const THEME_SWITCHING_CLASS = "mx_TelementThemeSwitching";

let suspensions = 0;

function whenTwoFramesDrawn(callback: () => void): void {
    window.requestAnimationFrame(() => window.requestAnimationFrame(callback));
}

/**
 * Stops every CSS transition while the theme switches, so that the whole app takes the new theme's colors in one frame
 * instead of buttons, fields and switches fading from the old colors while everything else changes at once.
 *
 * Call it before the theme's class or stylesheet changes. The returned function lets transitions run again; it waits
 * until a frame has been drawn in the new theme, so that hovering and pressing animate again but nothing animates from
 * the old theme. Switches that overlap keep transitions stopped until the last one is done.
 *
 * @returns the function to call once the new theme is in place, which does nothing after its first call.
 */
export function suspendTransitions(): () => void {
    suspensions++;
    document.documentElement.classList.add(THEME_SWITCHING_CLASS);

    let resumed = false;
    return (): void => {
        if (resumed) return;
        resumed = true;
        whenTwoFramesDrawn(() => {
            suspensions--;
            if (suspensions === 0) document.documentElement.classList.remove(THEME_SWITCHING_CLASS);
        });
    };
}
