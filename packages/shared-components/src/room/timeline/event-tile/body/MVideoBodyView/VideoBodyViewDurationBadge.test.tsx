/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import "@vector-im/compound-design-tokens/assets/web/css/compound-design-tokens.css";
import "@vector-im/compound-web/dist/style.css";
import "../../../../../telement/tokens.css";
import React from "react";
import { composeStories } from "@storybook/react-vite";
import { render, screen } from "@test-utils";
import { describe, it, expect } from "vitest";

import * as stories from "./VideoBodyView.stories.tsx";
import { loadInter } from "../../../../../test/utils/fonts";

const { Ready } = composeStories(stories);

describe("Video duration badge", () => {
    it("is 20px tall, on the grid, with its text centered", async () => {
        await loadInter(500);
        render(<Ready />);

        const badge = screen.getByText("1:05");
        const box = badge.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(badge);
        const text = range.getBoundingClientRect();
        expect(getComputedStyle(badge).fontSize).toBe("11px");
        expect(box.height).toBe(20);
        expect(text.top - box.top).toBe(box.bottom - text.bottom);
    });
});
