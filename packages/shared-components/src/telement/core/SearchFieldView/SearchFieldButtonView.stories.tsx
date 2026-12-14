/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { fn } from "storybook/test";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { SearchFieldButtonView } from "./SearchFieldButtonView";

const meta = {
    title: "Telement/Core/SearchFieldButtonView",
    component: SearchFieldButtonView,
    tags: ["autodocs"],
    args: {
        onClick: fn(),
    },
} satisfies Meta<typeof SearchFieldButtonView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A circle with only the magnifier, named by its aria-label. */
export const IconOnly: Story = {
    args: { "aria-label": "Search settings" },
};
