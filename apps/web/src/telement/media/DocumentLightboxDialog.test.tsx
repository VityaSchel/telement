/*
Copyright 2026 Viktor Shchelochkov

SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
Please see LICENSE files in the repository root for full details.
*/

// @vitest-environment happy-dom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventType, type MatrixClient, MatrixEvent, MsgType, Room } from "matrix-js-sdk/src/matrix";
import { act, fireEvent, render, screen, waitFor } from "test-utils-rtl";
import { stubClient } from "test-utils";

import Modal from "../../Modal";
import { checkMediaSavingAllowed, saveAs, saveMediaAs } from "./saveMediaAs";
import { DocumentLightboxDialog, openDocumentLightbox } from "./DocumentLightboxDialog";

vi.mock("./saveMediaAs", () => ({
    checkMediaSavingAllowed: vi.fn(),
    saveAs: vi.fn(),
    saveMediaAs: vi.fn(),
}));

function mkFileEvent(body = "README.md", mimetype = "text/markdown"): MatrixEvent {
    return new MatrixEvent({
        room_id: "!room:example.org",
        sender: "@user:example.org",
        event_id: "$readme",
        type: EventType.RoomMessage,
        origin_server_ts: new Date(2026, 10, 26, 10, 5).getTime(),
        content: { body, msgtype: MsgType.File, url: `mxc://example.org/${body}`, info: { mimetype } },
    });
}

describe("DocumentLightboxDialog", () => {
    let client: MatrixClient;

    beforeEach(() => {
        client = stubClient();
        vi.mocked(checkMediaSavingAllowed).mockReturnValue(undefined);
        vi.mocked(saveMediaAs).mockResolvedValue(undefined);
        vi.mocked(saveAs).mockResolvedValue(undefined);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.mocked(saveMediaAs).mockReset();
        vi.mocked(saveAs).mockReset();
    });

    it("names the viewer after the file and mounts the document's viewer", async () => {
        render(<DocumentLightboxDialog mxEvent={mkFileEvent()} onFinished={vi.fn()} />);

        expect(screen.getByRole("dialog", { name: "README.md" })).toBeInTheDocument();
        // The viewer is code split, so it shows up once its chunk has loaded.
        expect(await screen.findByRole("status")).toHaveTextContent("Loading document");
    });

    it("moves focus to its first control, the date when the sender's profile can't be shown", async () => {
        render(<DocumentLightboxDialog mxEvent={mkFileEvent()} onFinished={vi.fn()} />);

        await waitFor(() => expect(screen.getByRole("link", { name: /2026/ })).toHaveFocus());
    });

    it("mounts the PDF viewer, with no page field or zoom before the document is laid out", async () => {
        render(<DocumentLightboxDialog mxEvent={mkFileEvent("spec.pdf", "application/pdf")} onFinished={vi.fn()} />);

        // The PDF viewer offers them once its frame has laid the document out, which nothing does under test.
        expect(await screen.findByTestId("pdf-iframe")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Zoom in" })).toBeNull();
        expect(screen.queryByRole("group")).toBeNull();
    });

    it("closes on Escape", () => {
        const onFinished = vi.fn();
        render(<DocumentLightboxDialog mxEvent={mkFileEvent()} onFinished={onFinished} />);

        fireEvent.keyDown(screen.getByRole("button", { name: "Close" }), { key: "Escape" });

        expect(onFinished).toHaveBeenCalledTimes(1);
    });

    it("closes on Escape pressed in the PDF, which its frame passes on", async () => {
        const onFinished = vi.fn();
        render(<DocumentLightboxDialog mxEvent={mkFileEvent("spec.pdf", "application/pdf")} onFinished={onFinished} />);
        const frame = await screen.findByTestId("pdf-iframe");

        // What PdfViewer does with the frame's `escape` message
        frame.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));

        expect(onFinished).toHaveBeenCalledTimes(1);
    });

    it("closes from its close button", () => {
        const onFinished = vi.fn();
        render(<DocumentLightboxDialog mxEvent={mkFileEvent()} onFinished={onFinished} />);

        fireEvent.click(screen.getByRole("button", { name: "Close" }));

        expect(onFinished).toHaveBeenCalledTimes(1);
    });

    it("keeps focus inside while it is open", async () => {
        render(
            <>
                <button>Outside</button>
                <DocumentLightboxDialog mxEvent={mkFileEvent()} onFinished={vi.fn()} />
            </>,
        );
        await waitFor(() => expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true));

        act(() => screen.getByRole("button", { name: "Outside" }).focus());

        await waitFor(() => expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true));
    });

    it("saves the message's file with Save as…", async () => {
        const mxEvent = mkFileEvent();
        render(<DocumentLightboxDialog mxEvent={mxEvent} onFinished={vi.fn()} />);

        fireEvent.click(screen.getByRole("button", { name: "Save as…" }));

        await waitFor(() => expect(saveMediaAs).toHaveBeenCalledWith(mxEvent, expect.anything()));
    });

    it("opens the message's options menu from its options button", async () => {
        render(<DocumentLightboxDialog mxEvent={mkFileEvent()} onFinished={vi.fn()} />);

        const options = screen.getByRole("button", { name: "Options" });
        expect(screen.queryByRole("menu")).toBeNull();
        fireEvent.click(options);

        expect(await screen.findByRole("menu")).toBeInTheDocument();
        expect(options).toHaveAttribute("aria-expanded", "true");
        expect(screen.getByRole("menuitem", { name: "Forward" })).toBeInTheDocument();
    });

    it("shows an error when the file can no longer be opened", () => {
        const mxEvent = mkFileEvent();
        // A redaction leaves an event no viewer handles.
        mxEvent.makeRedacted(mxEvent, new Room(mxEvent.getRoomId()!, client, client.getSafeUserId()));

        render(<DocumentLightboxDialog mxEvent={mxEvent} onFinished={vi.fn()} />);

        expect(screen.getByRole("dialog", { name: "Document" })).toBeInTheDocument();
        expect(screen.getByRole("alert")).toHaveTextContent("Unable to load this file.");
    });

    it("shows an error when the file is redacted while it is open", async () => {
        const mxEvent = mkFileEvent();
        render(<DocumentLightboxDialog mxEvent={mxEvent} onFinished={vi.fn()} />);
        expect(await screen.findByRole("status")).toHaveTextContent("Loading document");

        act(() => {
            mxEvent.makeRedacted(mxEvent, new Room(mxEvent.getRoomId()!, client, client.getSafeUserId()));
        });

        expect(screen.getByRole("alert")).toHaveTextContent("Unable to load this file.");
    });

    describe("for a file a module opened", () => {
        it("shows the file in the viewer for its kind, named after it, with no sender or options", async () => {
            const blob = vi.fn(async () => new Blob(["# Hello"], { type: "text/markdown" }));

            render(
                <DocumentLightboxDialog
                    file={{ mimetype: "text/markdown", name: "notes.md", blob }}
                    onFinished={vi.fn()}
                />,
            );

            expect(screen.getByRole("dialog", { name: "notes.md" })).toBeInTheDocument();
            expect(await screen.findByRole("heading", { name: "Hello" })).toBeInTheDocument();
            expect(blob).toHaveBeenCalledOnce();
            expect(screen.queryByRole("button", { name: "Options" })).toBeNull();
            expect(screen.queryByRole("button", { name: "View profile" })).toBeNull();
        });

        it("moves focus to its first control, Save as…", async () => {
            const blob = vi.fn(async () => new Blob(["# Hello"], { type: "text/markdown" }));

            render(
                <DocumentLightboxDialog
                    file={{ mimetype: "text/markdown", name: "notes.md", blob }}
                    onFinished={vi.fn()}
                />,
            );

            await waitFor(() => expect(screen.getByRole("button", { name: "Save as…" })).toHaveFocus());
        });

        it("saves it under its name", async () => {
            const blob = vi.fn(async () => new Blob(["# Hello"], { type: "text/markdown" }));
            render(
                <DocumentLightboxDialog
                    file={{ mimetype: "text/markdown", name: "notes.md", blob }}
                    onFinished={vi.fn()}
                />,
            );

            fireEvent.click(screen.getByRole("button", { name: "Save as…" }));

            await waitFor(() => expect(saveAs).toHaveBeenCalledWith("notes.md", blob));
        });

        it("shows the viewer's load error when the file cannot be fetched", async () => {
            const blob = vi.fn(() => Promise.reject(new Error("module could not fetch the file")));

            render(
                <DocumentLightboxDialog
                    file={{ mimetype: "text/markdown", name: "notes.md", blob }}
                    onFinished={vi.fn()}
                />,
            );

            expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load this file.");
            // Still named after the file: the viewer was found, only the contents failed.
            expect(screen.getByRole("dialog", { name: "notes.md" })).toBeInTheDocument();
        });

        it("shows an error for a file no viewer can open", () => {
            render(
                <DocumentLightboxDialog
                    file={{ mimetype: "image/png", name: "cat.png", blob: vi.fn() }}
                    onFinished={vi.fn()}
                />,
            );

            expect(screen.getByRole("alert")).toHaveTextContent("Unable to load this file.");
        });
    });

    it("opens as a lightbox over the whole window", () => {
        const createDialog = vi
            .spyOn(Modal, "createDialog")
            .mockReturnValue({} as ReturnType<typeof Modal.createDialog>);
        const mxEvent = mkFileEvent();

        openDocumentLightbox({ mxEvent });

        expect(createDialog).toHaveBeenCalledWith(
            DocumentLightboxDialog,
            { mxEvent },
            "mx_Dialog_lightbox",
            undefined,
            true,
        );
    });
});
