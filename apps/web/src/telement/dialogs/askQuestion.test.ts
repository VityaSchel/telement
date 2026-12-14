/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

import { afterEach, describe, expect, it, vi } from "vitest";

import Modal from "../../Modal";
import QuestionDialog from "../../components/views/dialogs/QuestionDialog";
import { askQuestion } from "./askQuestion";

describe("askQuestion", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each([
        [[true], true],
        [[false], false],
        [[], false],
    ])("asks in a question dialog named by its title, and answers %j as %s", async (result, confirmed) => {
        const createDialog = vi
            .spyOn(Modal, "createDialog")
            .mockReturnValue({ finished: Promise.resolve(result), close: vi.fn() } as never);

        await expect(askQuestion({ title: "Delete the pack?", button: "Delete" })).resolves.toBe(confirmed);
        expect(createDialog).toHaveBeenCalledWith(QuestionDialog, {
            title: "Delete the pack?",
            ariaLabel: "Delete the pack?",
            button: "Delete",
        });
    });

    it("keeps a name it is given", async () => {
        const createDialog = vi
            .spyOn(Modal, "createDialog")
            .mockReturnValue({ finished: Promise.resolve([]), close: vi.fn() } as never);

        await askQuestion({ title: "Discard?", ariaLabel: "Discard the changes" });
        expect(createDialog).toHaveBeenCalledWith(QuestionDialog, {
            title: "Discard?",
            ariaLabel: "Discard the changes",
        });
    });
});
