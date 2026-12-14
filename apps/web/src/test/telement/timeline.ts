/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

/** The timeline's message layouts. */
export type Layout = "group" | "irc" | "bubble";

/** The class EventTileView gives an event's root in each layout. */
export const LAYOUT_CLASS: Record<Layout, string> = { group: "layoutGroup", irc: "layoutIrc", bubble: "layoutBubble" };

/** A live poll option the reader didn't pick, as PollOption renders it once the reader voted and the counts show. */
export function option(text: string, votes: string, percent: number): string {
    return `
        <div class="mx_PollOption">
            <label class="mx_StyledRadioButton mx_PollOption_live-option mx_StyledRadioButton_enabled">
                <input type="radio" name="poll" value="${text}" aria-label="${text}, ${votes}">
                <div><div></div></div>
                <div class="mx_StyledRadioButton_content">
                    <div aria-hidden="true">
                        <div class="mx_PollOption_content">
                            <div class="mx_PollOption_optionText">${text}</div>
                            <div class="mx_PollOption_optionVoteCount">${votes}</div>
                        </div>
                    </div>
                </div>
                <div class="mx_StyledRadioButton_spacer"></div>
            </label>
            <div class="mx_PollOption_popularityBackground">
                <div class="mx_PollOption_popularityAmount" style="width: ${percent}%"></div>
            </div>
        </div>
    `;
}
