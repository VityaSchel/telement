/*
Copyright 2024 New Vector Ltd.
Copyright 2023 The Matrix.org Foundation C.I.C.

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only OR LicenseRef-Element-Commercial
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import { vi, describe, it, expect } from "vitest";
import React from "react";
import { render } from "test-utils-rtl";
import userEvent from "@testing-library/user-event";
import { Room } from "matrix-js-sdk/src/matrix";
import { stubClient } from "test-utils";

import ContentMessages from "../../ContentMessages";
import { RoomUpload } from "../../models/RoomUpload";
import UploadBar from "./UploadBar";

describe("UploadBar", () => {
    const client = stubClient();
    const room = new Room("!room;server", client, client.getSafeUserId());

    it("should pluralise 5 files correctly", () => {
        vi.spyOn(ContentMessages.sharedInstance(), "getCurrentUploads").mockReturnValue([
            new RoomUpload(room.roomId, "file1.jpg", undefined, 420),
            new RoomUpload(room.roomId, "file2"),
            new RoomUpload(room.roomId, "file3"),
            new RoomUpload(room.roomId, "file4"),
            new RoomUpload(room.roomId, "file5"),
        ]);

        const { getByText } = render(<UploadBar room={room} />);
        expect(getByText("Uploading file1.jpg and 4 others (420 B)")).toBeInTheDocument();
    });

    it("should render a single upload correctly", () => {
        vi.spyOn(ContentMessages.sharedInstance(), "getCurrentUploads").mockReturnValue([
            new RoomUpload(room.roomId, "file1.zip", undefined, 420000000),
        ]);

        const { getByText } = render(<UploadBar room={room} />);
        expect(getByText("Uploading file1.zip (400.54 MB)")).toBeInTheDocument();
    });

    it("says what a file still being made is doing, without a size, and cancels it", async () => {
        const upload = new RoomUpload(room.roomId, "GIF");
        upload.preparingLabel = "Preparing GIF…";
        vi.spyOn(ContentMessages.sharedInstance(), "getCurrentUploads").mockReturnValue([upload]);
        const cancel = vi.spyOn(ContentMessages.sharedInstance(), "cancelUpload").mockReturnValue();

        const { container, getByText, getByRole } = render(<UploadBar room={room} />);
        expect(getByText("Preparing GIF…")).toBeInTheDocument();
        expect(container.querySelector("progress")).toHaveAttribute("value", "0");
        await userEvent.click(getByRole("button"));

        expect(cancel).toHaveBeenCalledWith(upload);
    });
});
