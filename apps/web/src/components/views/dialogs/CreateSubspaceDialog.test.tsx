/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { render, screen } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { mkSpace, stubClient } from "test-utils";

import CreateSubspaceDialog from "./CreateSubspaceDialog";
import DMRoomMap from "../../../utils/DMRoomMap";
import { hasModuleClass } from "../../../test/telement/moduleClass";

describe("<CreateSubspaceDialog />", () => {
    it("ends in the dialogs' shared footer, the prompt at its start, then Cancel and Add", async () => {
        const client = stubClient();
        vi.spyOn(DMRoomMap, "shared").mockReturnValue(new DMRoomMap(client));
        const onFinished = vi.fn();
        render(
            <CreateSubspaceDialog
                space={mkSpace(client, "!space:example.org")}
                onAddExistingSpaceClick={vi.fn()}
                onFinished={onFinished}
            />,
        );
        const cancel = screen.getByRole("button", { name: "Cancel" });
        const add = screen.getByRole("button", { name: "Add" });
        const footer = add.parentElement!;

        expect(hasModuleClass(footer, "footer")).toBe(true);
        expect([...footer.children].slice(-2)).toEqual([cancel, add]);
        expect(hasModuleClass(cancel, "button") && hasModuleClass(add, "button")).toBe(true);
        expect(footer).toHaveTextContent("Want to add an existing space instead?");

        await userEvent.click(cancel);
        expect(onFinished).toHaveBeenCalledWith(false);
    });
});
